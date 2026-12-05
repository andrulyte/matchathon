// Event-day attendance: import, simulation and the problems it causes for teams.
// Plain TypeScript with no React imports.
import {
  REQUIREMENT_PRESETS,
  classifyRoles,
  evaluateTeams,
  requirementsOf,
  type EventConfig,
  type Participant,
  type Team,
} from "./matching";

export type AttendanceStatus = "checked_in" | "cancelled";

export interface AttendanceRecord {
  status: AttendanceStatus;
  /** ISO time of check-in, when known. */
  at?: string;
}

/** Participant id -> record. People without a record have not checked in yet. */
export type Attendance = Record<string, AttendanceRecord>;

export interface AttendanceImport {
  attendance: Attendance;
  matched: number;
  /** Rows that matched no registration (by id or email). */
  unmatched: string[];
  /** Rows for people already checked in earlier in the file. */
  duplicates: string[];
  errors: string[];
}

const normEmail = (s: string) => s.trim().toLowerCase();

function splitCsvLine(line: string): string[] {
  const out: string[] = [];
  let cur = "";
  let q = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (q) {
      if (ch === '"' && line[i + 1] === '"') {
        cur += '"';
        i++;
      } else if (ch === '"') q = false;
      else cur += ch;
    } else if (ch === '"') q = true;
    else if (ch === ",") {
      out.push(cur);
      cur = "";
    } else cur += ch;
  }
  out.push(cur);
  return out.map((s) => s.trim());
}

/**
 * Reads an attendance export (e.g. a Luma guest list or a check-in sheet).
 * Matches rows to registrations by participant id or email, never by name.
 */
export function parseAttendanceCsv(text: string, participants: Participant[]): AttendanceImport {
  const result: AttendanceImport = {
    attendance: {},
    matched: 0,
    unmatched: [],
    duplicates: [],
    errors: [],
  };
  const lines = text.split(/\r?\n/).filter((l) => l.trim());
  const header = lines[0];
  if (!header) return { ...result, errors: ["The file is empty."] };
  const cols = splitCsvLine(header).map((h) => h.toLowerCase().replace(/[^a-z]/g, ""));
  const idx = (...names: string[]) => cols.findIndex((c) => names.includes(c));
  const ix = {
    id: idx("participantid", "id", "guestid"),
    email: idx("email"),
    status: idx("status", "attendance", "attendancestatus"),
    checkedIn: idx("checkedin"),
    at: idx("checkedinat", "checkintime", "timestamp"),
  };
  if (ix.id < 0 && ix.email < 0)
    return { ...result, errors: ['Needs a "participant_id" or "email" column.'] };
  if (ix.status < 0 && ix.checkedIn < 0 && ix.at < 0)
    return { ...result, errors: ['Needs a "status", "checked_in" or "checked_in_at" column.'] };

  const byId = new Map(participants.map((p) => [p.id, p]));
  const byEmail = new Map(participants.filter((p) => p.email).map((p) => [normEmail(p.email), p]));

  lines.slice(1).forEach((line, li) => {
    const c = splitCsvLine(line);
    const get = (i: number) => (i >= 0 ? (c[i] ?? "") : "");
    const p = byId.get(get(ix.id)) ?? byEmail.get(normEmail(get(ix.email)));
    const rowLabel = get(ix.email) || get(ix.id) || `row ${li + 2}`;
    if (!p) {
      result.unmatched.push(rowLabel);
      return;
    }
    const status = get(ix.status).toLowerCase();
    const at = get(ix.at);
    let s: AttendanceStatus | null = null;
    if (/cancel/.test(status)) s = "cancelled";
    else if (/^(checked.?in|present|attended|yes|true|1)$/.test(status)) s = "checked_in";
    else if (/^(yes|true|1)$/i.test(get(ix.checkedIn))) s = "checked_in";
    else if (ix.status < 0 && ix.checkedIn < 0 && at) s = "checked_in";
    if (!s) return;
    const prev = result.attendance[p.id];
    if (prev?.status === "checked_in" && s === "checked_in") {
      result.duplicates.push(rowLabel);
      return;
    }
    result.attendance[p.id] = at ? { status: s, at } : { status: s };
    result.matched++;
  });
  return result;
}

export function attendanceToCsv(participants: Participant[], attendance: Attendance): string {
  const q = (s: string) => `"${s.replace(/"/g, '""')}"`;
  const rows = ["participant_id,email,status,checked_in_at"];
  for (const p of participants) {
    const r = attendance[p.id];
    rows.push([p.id, p.email, r?.status ?? "not_checked_in", r?.at ?? ""].map(q).join(","));
  }
  return rows.join("\n") + "\n";
}

/**
 * A reproducible event day: most accepted people check in, but some teams
 * lose essential people (a team's software engineers, a designer, and enough
 * members to drop teams below minimum size), and two people cancel.
 */
export function simulateEventDay(teams: Team[], accepted: Participant[], date: string): Attendance {
  const missing = new Set<string>();
  const cancelled = new Set<string>();
  const isSE = (roles: string[]) => roles.includes("Software Engineer");
  const [t0, t1, t2, t3, t4] = teams;
  // Team 1 loses every software engineer it has.
  t0?.members.filter((m) => isSE(m.roles)).forEach((m) => missing.add(m.participant.id));
  // Team 2 loses its designers and one more person.
  t1?.members
    .filter((m) => m.roles.includes("UX/UI Designer"))
    .forEach((m) => missing.add(m.participant.id));
  const t1Other = t1?.members.find((m) => !missing.has(m.participant.id));
  if (t1Other) missing.add(t1Other.participant.id);
  // Team 3 loses two people, including a software engineer if it has one.
  const t2Order = [...(t2?.members ?? [])].sort(
    (a, b) => Number(isSE(b.roles)) - Number(isSE(a.roles)),
  );
  t2Order.slice(0, 2).forEach((m) => missing.add(m.participant.id));
  // Two cancellations elsewhere.
  for (const t of [t3, t4]) {
    const m = t?.members.at(-1);
    if (m) cancelled.add(m.participant.id);
  }

  const attendance: Attendance = {};
  let minute = 0;
  for (const p of accepted) {
    if (cancelled.has(p.id)) attendance[p.id] = { status: "cancelled" };
    else if (!missing.has(p.id)) {
      const t = new Date(`${date}T08:30:00Z`);
      t.setUTCMinutes(t.getUTCMinutes() + (minute++ % 45));
      attendance[p.id] = { status: "checked_in", at: t.toISOString() };
    }
  }
  return attendance;
}

export const isPresent = (attendance: Attendance | null, id: string) =>
  !attendance || attendance[id]?.status === "checked_in";

/** What attendance has broken, team by team, in plain language. */
export function attendanceIssues(
  teams: Team[],
  attendance: Attendance,
  config: EventConfig,
): string[] {
  const present = new Set(
    Object.keys(attendance).filter((id) => attendance[id]?.status === "checked_in"),
  );
  const now = evaluateTeams(teams, config, present);
  const issues: string[] = [];
  teams.forEach((t, i) => {
    const n = now[i]!;
    if (n.members.length < config.minSize)
      issues.push(
        `${t.name} has only ${n.members.length} checked-in participant(s) (minimum ${config.minSize}).`,
      );
    for (const r of requirementsOf(config, t.challenge)) {
      if (!r.mandatory) continue;
      const before = t.requirements.find((x) => x.label === r.label)?.count ?? 0;
      const after = n.requirements.find((x) => x.label === r.label)?.count ?? 0;
      if (after >= r.min || before < r.min) continue;
      issues.push(
        before === 1
          ? `${t.name} has lost its only ${r.label.toLowerCase()}.`
          : `${t.name} is missing mandatory ${r.label.toLowerCase()} expertise.`,
      );
    }
  });
  return issues;
}

export interface SkillShortage {
  label: string;
  expected: number;
  present: number;
  /** People needed to give every team its mandatory share of this skill. */
  mandatoryNeed: number;
}

/** Expected vs present people per skill group, e.g. "Software engineer: 11 expected, 8 present". */
export function skillShortages(
  teams: Team[],
  accepted: Participant[],
  attendance: Attendance,
  config: EventConfig,
): SkillShortage[] {
  const roles = new Map(accepted.map((p) => [p.id, classifyRoles(p)]));
  return REQUIREMENT_PRESETS.map((preset) => {
    const has = (id: string) => preset.anyOf.some((r) => roles.get(id)?.includes(r));
    const mandatoryNeed = teams.reduce(
      (s, t) =>
        s +
        (requirementsOf(config, t.challenge).find((r) => r.mandatory && r.label === preset.label)
          ?.min ?? 0),
      0,
    );
    return {
      label: preset.label,
      expected: accepted.filter((p) => has(p.id)).length,
      present: accepted.filter((p) => has(p.id) && attendance[p.id]?.status === "checked_in")
        .length,
      mandatoryNeed,
    };
  }).filter((s) => s.expected > 0);
}
