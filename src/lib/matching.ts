import solver, { type Model } from "javascript-lp-solver";
import Papa from "papaparse";
// Deterministic team-matching engine for Matchathon. Pure functions, no randomness.

export type Experience = "beginner" | "intermediate" | "expert";

export const ROLES = [
  "Software Engineer",
  "AI / ML Engineer",
  "Data Scientist",
  "UX/UI Designer",
  "Product Manager",
  "Project Manager",
  "Founder",
  "Researcher",
  "Marketing / BizDev",
  "Beginner / Student",
] as const;
export type Role = (typeof ROLES)[number];

export interface Participant {
  id: string;
  name: string;
  email: string;
  background: string;
  primarySkills: string[];
  secondarySkills: string[];
  experience: Experience;
  preferredRole: string;
  projectPreferences: string[];
  hackathons: number;
  learningGoals: string;
  preferredTeammates: string[];
  confirmed: boolean;
  order: number;
  attendance?: "expected" | "checked-in" | "cancelled";
  skillRoles?: string[];
  originalResponses?: Record<string, string>;
}

export interface Challenge {
  name: string;
  maxTeams: number;
  minTeams?: number;
  description?: string;
  capacity?: number;
  requiredSkills?: { skill: string; count: number }[];
  preferredSkills?: string[];
  backgrounds?: string[];
  priority?: number;
}

export interface EventConfig {
  eventName: string;
  date: string;
  venue?: string;
  categories?: string[];
  weights?: Record<string, number>;
  capacity: number;
  minSize: number;
  maxSize: number;
  challenges: Challenge[];
}

/** The four groups every team should ideally cover. */
export const COVERAGE_GROUPS: { key: string; label: string; roles: Role[] }[] = [
  { key: "dev", label: "Engineering", roles: ["Software Engineer"] },
  { key: "ai", label: "AI / Data", roles: ["AI / ML Engineer", "Data Scientist"] },
  { key: "design", label: "Design", roles: ["UX/UI Designer"] },
  {
    key: "product",
    label: "Product / Leadership",
    roles: ["Product Manager", "Project Manager", "Founder"],
  },
];

const KEYWORDS: [Role, string[]][] = [
  ["Software Engineer", ["software", "developer", "engineer", "react", "typescript", "javascript", "backend", "frontend", "fullstack", "full-stack", "node", "java", "go", "rust", "web"]],
  ["AI / ML Engineer", ["machine learning", "ml", "ai", "llm", "pytorch", "tensorflow", "nlp", "computer vision", "deep learning"]],
  ["Data Scientist", ["data", "analytics", "analyst", "sql", "statistics", "pandas", "visualization"]],
  ["UX/UI Designer", ["design", "ux", "ui", "figma", "prototyping", "user research"]],
  ["Product Manager", ["product", "roadmap", "product owner", "strategy"]],
  ["Project Manager", ["project manag", "scrum", "agile", "coordination", "delivery"]],
  ["Founder", ["founder", "entrepreneur", "startup", "ceo"]],
  ["Researcher", ["research", "phd", "domain expert", "academic", "healthcare", "climate"]],
  ["Marketing / BizDev", ["marketing", "sales", "business development", "growth", "pitch"]],
];

function matchesKeyword(text: string, kw: string): boolean {
  // Short keywords must match whole words ("ai" should not match "maintain").
  if (kw.length <= 3) return new RegExp(`(^|[^a-z])${kw}([^a-z]|$)`).test(text);
  return text.includes(kw);
}

/** A participant can hold several roles; never forced into one. */
export function classifyRoles(p: Participant): Role[] {
  if (p.skillRoles) return p.skillRoles as Role[];
  const text = [p.background, p.preferredRole, ...p.primarySkills, ...p.secondarySkills]
    .join(" | ")
    .toLowerCase();
  const roles: Role[] = [];
  for (const [role, kws] of KEYWORDS) {
    if (kws.some((kw) => matchesKeyword(text, kw))) roles.push(role);
  }
  if (p.experience === "beginner" || /student/.test(text)) roles.push("Beginner / Student");
  return roles.length ? roles : ["Beginner / Student"];
}

export function coveredGroups(roles: Role[]): Set<string> {
  const s = new Set<string>();
  for (const g of COVERAGE_GROUPS) if (g.roles.some((r) => roles.includes(r))) s.add(g.key);
  return s;
}

const EXP_SCORE: Record<Experience, number> = { beginner: 1, intermediate: 2, expert: 3 };

// ---------- Selection & waitlist ----------

export interface SelectionResult {
  accepted: Participant[];
  waitlist: { participant: Participant; reason: string }[];
  reasons: Record<string, string>;
}

/**
 * Picks who gets a seat when registrations exceed capacity.
 * Priority: organiser overrides, then confirmed attendance, then registration order.
 */
export function selectParticipants(
  all: Participant[],
  capacity: number,
  overrides: Record<string, "accept" | "waitlist"> = {},
): SelectionResult {
  const rank = (p: Participant) => {
    const o = overrides[p.id];
    return (o === "accept" ? 0 : o === "waitlist" ? 2 : 1) * 1e6 + (p.confirmed ? 0 : 1e5) + p.order;
  };
  const sorted = [...all].sort((a, b) => rank(a) - rank(b));
  const cap = Math.max(0, capacity);
  const accepted: Participant[] = [];
  const waitlist: SelectionResult["waitlist"] = [];
  const reasons: Record<string, string> = {};
  sorted.forEach((p, i) => {
    const forcedOut = overrides[p.id] === "waitlist";
    if (i < cap && !forcedOut) {
      accepted.push(p);
      reasons[p.id] =
        overrides[p.id] === "accept"
          ? "Accepted by organiser override."
          : p.confirmed
            ? `Confirmed attendance, registration #${p.order}.`
            : `Seat available after confirmed participants (registration #${p.order}).`;
    } else {
      const reason = forcedOut
        ? "Moved to waitlist by organiser."
        : `Venue full (${cap} seats). ${p.confirmed ? "Confirmed" : "Not yet confirmed"}, registration #${p.order}.`;
      reasons[p.id] = reason;
      waitlist.push({ participant: p, reason });
    }
  });
  return { accepted, waitlist, reasons };
}

// ---------- Team formation ----------

export interface Team {
  id: string;
  name: string;
  challenge: string;
  members: { participant: Participant; roles: Role[] }[];
  score: number;
  coverage: string[];
  missing: string[];
  explanation: string[];
  locked?: boolean;
  lockedParticipants?: string[];
}

export interface MatchResult {
  teams: Team[];
  unassigned: { participant: Participant; reason: string }[];
  warnings: string[];
}

const TEAM_NAMES = ["Aurora", "Fika", "Gamla Stan", "Södermalm", "Archipelago", "Midsummer", "Lagom", "Norrsken", "Djurgården", "Kista", "Saltsjö", "Vasa", "Skansen", "Mälaren", "Ekoln", "Birka"];

/** How many teams fit n people within [min, max]. Returns 0 when impossible. */
export function teamCount(n: number, min: number, max: number): number {
  if (n < min || min < 1 || max < min) return 0;
  const k = Math.ceil(n / max);
  if (k * min <= n) return k;
  return Math.floor(n / min);
}

function heuristicTeams(accepted: Participant[], config: EventConfig): MatchResult {
  const warnings: string[] = [];
  const { minSize, maxSize } = config;
  const n = accepted.length;
  let k = teamCount(n, minSize, maxSize);

  const challengeSlots: string[] = [];
  for (const c of config.challenges) for (let i = 0; i < c.maxTeams; i++) challengeSlots.push(c.name);
  if (config.challenges.length && k > challengeSlots.length) {
    warnings.push(`Only ${challengeSlots.length} team slots across challenges, so ${k - challengeSlots.length} team(s) could not be formed.`);
    k = challengeSlots.length;
  }
  if (k === 0) {
    return {
      teams: [],
      unassigned: accepted.map((p) => ({ participant: p, reason: `Not enough participants for a team of at least ${minSize}.` })),
      warnings: [...warnings, `Cannot form any team: ${n} accepted participant(s), minimum team size ${minSize}.`],
    };
  }

  // Assign challenges to team slots by overall demand (deterministic).
  const demand = new Map<string, number>();
  for (const p of accepted) p.projectPreferences.forEach((c, i) => demand.set(c, (demand.get(c) ?? 0) + (3 - Math.min(i, 2))));
  const slotsByDemand = config.challenges.length
    ? [...challengeSlots]
        .map((c, i) => ({ c, i }))
        .sort((a, b) => (demand.get(b.c) ?? 0) - (demand.get(a.c) ?? 0) || a.i - b.i)
    : [];
  // Spread: take one slot per challenge in demand order before second slots.
  const picked: string[] = [];
  const used = new Map<string, number>();
  for (let round = 0; picked.length < k && round < 100; round++) {
    for (const { c } of slotsByDemand) {
      if (picked.length >= k) break;
      const u = used.get(c) ?? 0;
      const max = config.challenges.find((x) => x.name === c)?.maxTeams ?? 0;
      if (u === round && u < max) {
        picked.push(c);
        used.set(c, u + 1);
      }
    }
  }

  const capacityPerTeam = Math.min(maxSize, Math.ceil(n / k));
  const seats = Math.min(n, k * maxSize);
  const teams = Array.from({ length: k }, (_, i) => ({
    challenge: picked[i] ?? "Open track",
    members: [] as { participant: Participant; roles: Role[] }[],
  }));

  const withRoles = accepted.map((p) => ({ participant: p, roles: classifyRoles(p) }));
  // Rarest skills placed first so they spread across teams; experts before beginners.
  const groupFreq = new Map<string, number>();
  for (const w of withRoles) for (const g of coveredGroups(w.roles)) groupFreq.set(g, (groupFreq.get(g) ?? 0) + 1);
  const rarity = (roles: Role[]) => {
    const gs = [...coveredGroups(roles)];
    return gs.length ? Math.min(...gs.map((g) => groupFreq.get(g) ?? 0)) : 1e4;
  };
  const ordered = [...withRoles].sort(
    (a, b) =>
      rarity(a.roles) - rarity(b.roles) ||
      EXP_SCORE[b.participant.experience] - EXP_SCORE[a.participant.experience] ||
      a.participant.order - b.participant.order,
  );

  const unassigned: MatchResult["unassigned"] = [];
  let placed = 0;
  for (const w of ordered) {
    if (placed >= seats) {
      unassigned.push({ participant: w.participant, reason: "All team seats are full under the current team size limits." });
      continue;
    }
    let best = -1;
    let bestGain = -Infinity;
    teams.forEach((t, ti) => {
      if (t.members.length >= capacityPerTeam) return;
      const have = new Set<string>();
      t.members.forEach((m) => coveredGroups(m.roles).forEach((g) => have.add(g)));
      let gain = 0;
      for (const g of coveredGroups(w.roles)) if (!have.has(g)) gain += 10;
      const expSum = t.members.reduce((s, m) => s + EXP_SCORE[m.participant.experience], 0);
      if (w.participant.experience === "expert") gain -= t.members.filter((m) => m.participant.experience === "expert").length * 6;
      gain -= expSum * 0.3;
      const prefIdx = w.participant.projectPreferences.indexOf(t.challenge);
      if (prefIdx >= 0) gain += 6 - prefIdx * 2;
      const names = t.members.map((m) => m.participant.name.toLowerCase());
      if (w.participant.preferredTeammates.some((pt) => names.includes(pt.toLowerCase()))) gain += 8;
      if (t.members.some((m) => m.participant.preferredTeammates.some((pt) => pt.toLowerCase() === w.participant.name.toLowerCase()))) gain += 8;
      gain -= t.members.length * 2; // fill evenly
      if (gain > bestGain) {
        bestGain = gain;
        best = ti;
      }
    });
    const target = teams[best];
    if (!target) {
      unassigned.push({ participant: w.participant, reason: "No team had a free seat." });
      continue;
    }
    target.members.push(w);
    placed++;
  }

  const result: Team[] = teams.map((t, i) => describeTeam(t, i, minSize));
  for (const t of result) if (t.members.length < minSize) warnings.push(`${t.name} has only ${t.members.length} members (minimum ${minSize}).`);
  if (unassigned.length) warnings.push(`${unassigned.length} accepted participant(s) could not be placed in a team.`);
  return { teams: result, unassigned, warnings };
}

function describeTeam(
  t: { challenge: string; members: { participant: Participant; roles: Role[] }[] },
  i: number,
  _minSize: number,
): Team {
  const have = new Set<string>();
  t.members.forEach((m) => coveredGroups(m.roles).forEach((g) => have.add(g)));
  const coverage = COVERAGE_GROUPS.filter((g) => have.has(g.key)).map((g) => g.label);
  const missing = COVERAGE_GROUPS.filter((g) => !have.has(g.key)).map((g) => g.label);
  const exps = t.members.map((m) => m.participant.experience);
  const experts = exps.filter((e) => e === "expert").length;
  const beginners = exps.filter((e) => e === "beginner").length;
  const balance = t.members.length ? 1 - Math.abs(experts - beginners) / t.members.length : 0;
  const prefHits = t.members.filter((m) => m.participant.projectPreferences.includes(t.challenge)).length;
  const prefRate = t.members.length ? prefHits / t.members.length : 0;
  const score = Math.round((coverage.length / COVERAGE_GROUPS.length) * 60 + balance * 20 + prefRate * 20);

  const explanation: string[] = [];
  explanation.push(coverage.length === 4 ? "Covers all four core skill areas." : `Covers ${coverage.join(", ") || "no core areas"}.`);
  explanation.push(`${experts} expert(s), ${beginners} beginner(s): ${balance >= 0.6 ? "well balanced" : "uneven experience mix"}.`);
  explanation.push(`${prefHits} of ${t.members.length} picked "${t.challenge}" as a preference.`);
  const pairs = t.members.filter((m) => m.participant.preferredTeammates.some((pt) => t.members.some((o) => o.participant.name.toLowerCase() === pt.toLowerCase())));
  if (pairs.length) explanation.push(`Keeps requested teammates together: ${pairs.map((p) => p.participant.name.split(" ")[0]).join(", ")}.`);

  return {
    id: `team-${i + 1}`,
    name: `Team ${TEAM_NAMES[i % TEAM_NAMES.length] ?? i + 1}`,
    challenge: t.challenge,
    members: t.members,
    score,
    coverage,
    missing,
    explanation,
  };
}

// ---------- CSV ----------

function splitCsvLine(line: string): string[] {
  const out: string[] = [];
  let cur = "";
  let q = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (q) {
      if (ch === '"' && line[i + 1] === '"') { cur += '"'; i++; }
      else if (ch === '"') q = false;
      else cur += ch;
    } else if (ch === '"') q = true;
    else if (ch === ",") { out.push(cur); cur = ""; }
    else cur += ch;
  }
  out.push(cur);
  return out.map((s) => s.trim());
}

const list = (s: string | undefined) => (s ?? "").split(/[;|]/).map((x) => x.trim()).filter(Boolean);

export function parseParticipantsCsv(text: string): { participants: Participant[]; errors: string[] } {
  const parsed = Papa.parse<string[]>(text, { skipEmptyLines: "greedy" });
  const lines = parsed.data.map((row) => row.map((cell) => `"${cell.replaceAll('"', '""')}"`).join(","));
  const errors: string[] = [];
  const header = lines[0];
  if (!header) return { participants: [], errors: ["The file is empty."] };
  const cols = splitCsvLine(header).map((h) => h.toLowerCase().replace(/[^a-z]/g, ""));
  const idx = (...names: string[]) => cols.findIndex((c) => names.includes(c));
  const ix = {
    id: idx("id", "participantid", "uniqueid"),
    name: idx("name", "fullname"),
    email: idx("email"),
    background: idx("background", "professionalbackground"),
    primary: idx("primaryskills", "skills"),
    secondary: idx("secondaryskills"),
    experience: idx("experience", "experiencelevel", "technicalexperiencelevel"),
    role: idx("preferredrole", "role"),
    prefs: idx("projectpreferences", "challenges"),
    hack: idx("hackathons", "previoushackathons", "previoushackathonexperience"),
    goals: idx("learninggoals"),
    mates: idx("preferredteammates"),
    confirmed: idx("confirmed", "attendanceconfirmation", "attendance"),
  };
  if (ix.name < 0) return { participants: [], errors: ['Missing a "name" column.'] };
  const participants: Participant[] = [];
  lines.slice(1).forEach((line, li) => {
    const c = splitCsvLine(line);
    const get = (i: number) => (i >= 0 ? c[i] ?? "" : "");
    const name = get(ix.name);
    if (!name) { errors.push(`Row ${li + 2}: no name, skipped.`); return; }
    const expRaw = get(ix.experience).toLowerCase();
    const experience: Experience = /expert|senior|advanced|3/.test(expRaw) ? "expert" : /begin|junior|student|1|none/.test(expRaw) ? "beginner" : "intermediate";
    participants.push({
      id: get(ix.id) || `p-${li + 1}`,
      name,
      email: get(ix.email),
      background: get(ix.background),
      primarySkills: list(get(ix.primary)),
      secondarySkills: list(get(ix.secondary)),
      experience,
      preferredRole: get(ix.role),
      projectPreferences: list(get(ix.prefs)),
      hackathons: Number.parseInt(get(ix.hack), 10) || 0,
      learningGoals: get(ix.goals),
      preferredTeammates: list(get(ix.mates)),
      confirmed: /^(y|yes|true|1|confirmed)$/i.test(get(ix.confirmed)),
      order: li + 1,
      attendance: "expected",
      originalResponses: Object.fromEntries(cols.map((col, i) => [col, get(i)])),
    });
  });
  const ids = new Set<string>();
  const emails = new Set<string>();
  const unique = participants.filter((p) => {
    const email = normalizeEmail(p.email);
    if (ids.has(p.id) || (email && emails.has(email))) { errors.push(`Duplicate registration: ${p.name}, skipped.`); return false; }
    ids.add(p.id); if (email) emails.add(email); return true;
  });
  return { participants: unique, errors };
}

export const CSV_TEMPLATE =
  "name,email,background,primary_skills,secondary_skills,experience,preferred_role,project_preferences,hackathons,learning_goals,preferred_teammates,confirmed\n" +
  'Anna Berg,anna@example.com,Backend engineer at a fintech,Python;Node,SQL,expert,Developer,Climate AI;HealthTech,4,Learn LLM agents,Erik Lund,yes\n';

export const normalizeEmail = (email: string) => email.trim().toLowerCase();
export const DEFAULT_WEIGHTS: Record<string, number> = { coverage: 8, expertise: 5, preferences: 6, teammates: 6, stability: 9 };
export function skillVector(p: Participant): string[] {
  return [...new Set([...classifyRoles(p), ...p.primarySkills, ...p.secondarySkills].map((s) => s.trim().toLowerCase()).filter(Boolean))];
}
export function skillSimilarity(a: Participant, b: Participant): number {
  const av = new Set(skillVector(a)); const bv = new Set(skillVector(b));
  const union = new Set([...av, ...bv]);
  return union.size ? [...av].filter((s) => bv.has(s)).length / union.size : 0;
}
export function configurationIssues(c: EventConfig): string[] {
  const errors: string[] = [];
  if (c.capacity < 1 || !Number.isInteger(c.capacity)) errors.push("Venue capacity must be a positive whole number.");
  if (c.minSize < 1 || c.maxSize < c.minSize) errors.push("Maximum team size must be at least the minimum team size.");
  if (new Set(c.challenges.map((x) => x.name.trim())).size !== c.challenges.length) errors.push("Challenge names must be unique.");
  for (const ch of c.challenges) {
    if (!ch.name.trim()) errors.push("Each challenge needs a name.");
    if ((ch.minTeams ?? 0) > ch.maxTeams) errors.push(`${ch.name}: minimum teams exceeds maximum teams.`);
    if ((ch.capacity ?? Infinity) < (ch.minTeams ?? 0) * c.minSize) errors.push(`${ch.name}: participant capacity is too small for its minimum teams.`);
    for (const req of ch.requiredSkills ?? []) if (req.count > c.maxSize) errors.push(`${ch.name}: ${req.count} ${req.skill} participants cannot fit in a team of ${c.maxSize}.`);
  }
  if (c.challenges.reduce((n, ch) => n + (ch.minTeams ?? 0) * c.minSize, 0) > c.capacity) errors.push("Challenge minimum teams exceed venue capacity.");
  return errors;
}
export function validateTeams(teams: Team[], c: EventConfig, allowed: Participant[], previous: Team[] = []): string[] {
  const errors = configurationIssues(c); const seen = new Set<string>(); const valid = new Set(allowed.map((p) => p.id));
  if (teams.reduce((n, t) => n + t.members.length, 0) > c.capacity) errors.push("Team assignments exceed venue capacity.");
  for (const t of teams) {
    if (t.members.length < c.minSize || t.members.length > c.maxSize) errors.push(`${t.name}: ${t.members.length} members, requires ${c.minSize}–${c.maxSize}.`);
    const ch = c.challenges.find((x) => x.name === t.challenge);
    if (c.challenges.length && !ch) errors.push(`${t.name}: unknown challenge.`);
    for (const m of t.members) {
      if (seen.has(m.participant.id)) errors.push(`${m.participant.name}: assigned to multiple teams.`);
      if (!valid.has(m.participant.id)) errors.push(`${m.participant.name}: not eligible for assignment.`);
      seen.add(m.participant.id);
    }
    for (const req of ch?.requiredSkills ?? []) {
      const count = t.members.filter((m) => classifyRoles(m.participant).includes(req.skill as Role) || skillVector(m.participant).includes(req.skill.toLowerCase())).length;
      if (count < req.count) errors.push(`${t.name}: missing ${req.count - count} ${req.skill}.`);
    }
  }
  for (const ch of c.challenges) {
    const ts = teams.filter((t) => t.challenge === ch.name);
    if (ts.length < (ch.minTeams ?? 0) || ts.length > ch.maxTeams) errors.push(`${ch.name}: team count outside challenge limits.`);
    if (ts.reduce((n, t) => n + t.members.length, 0) > (ch.capacity ?? Infinity)) errors.push(`${ch.name}: participant capacity exceeded.`);
  }
  for (const old of previous) {
    const current = teams.find((t) => t.id === old.id);
    if (old.locked && (!current || current.challenge !== old.challenge || old.members.map((m) => m.participant.id).sort().join() !== current.members.map((m) => m.participant.id).sort().join())) errors.push(`${old.name}: locked team changed.`);
    for (const id of old.lockedParticipants ?? []) if (!current?.members.some((m) => m.participant.id === id)) errors.push(`${old.name}: locked participant moved.`);
  }
  return [...new Set(errors)];
}
export function refreshTeams(teams: Team[], participants: Participant[], config: EventConfig): Team[] {
  return teams.map((t, i) => {
    const members = t.members.map((m) => ({ participant: participants.find((p) => p.id === m.participant.id) ?? m.participant, roles: classifyRoles(participants.find((p) => p.id === m.participant.id) ?? m.participant) }));
    return { ...t, ...describeTeam({ challenge: t.challenge, members }, i, config.minSize), id: t.id, name: t.name };
  });
}
export function attendanceIssues(teams: Team[], config: EventConfig, participants: Participant[]): string[] {
  const live = refreshTeams(teams, participants, config).map((t) => ({ ...t, members: t.members.filter((m) => m.participant.attendance === "checked-in") }));
  return validateTeams(live, config, participants.filter((p) => p.attendance === "checked-in"));
}
export function importAttendance(text: string, participants: Participant[]): { participants: Participant[]; errors: string[]; matched: number } {
  const parsed = Papa.parse<Record<string, string>>(text, { header: true, skipEmptyLines: "greedy", transformHeader: (h) => h.toLowerCase().replace(/[^a-z]/g, "") });
  const updates = new Map<string, Participant["attendance"]>(); const errors: string[] = [];
  for (const row of parsed.data) {
    const id = row['participantid'] || row['id']; const email = normalizeEmail(row['email'] ?? "");
    const matches = participants.filter((p) => id ? p.id === id : email && normalizeEmail(p.email) === email);
    const p = matches.length === 1 ? matches[0] : undefined;
    if (!p) { errors.push(`No unique ID or email match for ${id || email || "attendance row"}.`); continue; }
    const status = (row['status'] || row['attendance'] || row['checkedin'] || "checked-in").toLowerCase();
    if (/cancel/.test(status)) updates.set(p.id, "cancelled");
    else if (/^(checked-in|checkedin|yes|true|1|present)$/.test(status)) updates.set(p.id, "checked-in");
    else if (/^(expected|no|false|0|absent)$/.test(status)) updates.set(p.id, "expected");
    else errors.push(`${p.name}: unknown attendance status '${status}'.`);
  }
  return { participants: participants.map((p) => ({ ...p, attendance: updates.get(p.id) ?? p.attendance ?? "expected" })), errors, matched: updates.size };
}

/** MILP assignment: all returned teams satisfy hard constraints; no LLM or random decisions. */
export function formTeams(input: Participant[], config: EventConfig, previous: Team[] = []): MatchResult {
  const people = input.slice(0, config.capacity).sort((a, b) => a.order - b.order || a.id.localeCompare(b.id));
  const issues = configurationIssues(config);
  const lockedMissing = previous.filter((t) => t.locked || t.lockedParticipants?.length).flatMap((t) => t.members.filter((m) => (t.locked || t.lockedParticipants?.includes(m.participant.id)) && !people.some((p) => p.id === m.participant.id)).map((m) => `${t.name}: locked ${m.participant.name} is unavailable. Unlock or change the attendance before reshuffling.`));
  const fail = (warnings: string[]): MatchResult => ({ teams: [], warnings, unassigned: input.map((participant) => ({ participant, reason: warnings.join(" ") })) });
  if (issues.length || lockedMissing.length) return fail([...issues, ...lockedMissing]);
  const base = heuristicTeams(people, config);
  if (!base.teams.length) return fail(base.warnings);
  let slots = previous.length ? previous.map((t) => ({ ...t })) : base.teams;
  const maxK = Math.min(slots.length, teamCount(people.length, config.minSize, config.maxSize));
  const weights = { ...DEFAULT_WEIGHTS, ...config.weights };
  for (let k = maxK; k >= 1; k--) {
    const selected = slots.slice(0, k);
    if (previous.slice(k).some((t) => t.locked || t.lockedParticipants?.length)) continue;
    const model: Model = { optimize: 'benefit', opType: 'max', constraints: {}, variables: {}, binaries: {}, tolerance: 0.02 };
    model.constraints['venue'] = { max: config.capacity };
    people.forEach((_, pi) => { model.constraints[`p${pi}`] = { max: 1 }; });
    config.challenges.forEach((ch, ci) => { model.constraints[`cap${ci}`] = { max: ch.capacity ?? config.capacity }; });
    selected.forEach((t, ti) => {
      model.constraints[`size${ti}`] = { min: config.minSize, max: config.maxSize };
      const ch = config.challenges.find((x) => x.name === t.challenge);
      (ch?.requiredSkills ?? []).forEach((req, ri) => { model.constraints[`req${ti}_${ri}`] = { min: req.count }; });
      for (const g of COVERAGE_GROUPS) {
        model.constraints[`cover${ti}_${g.key}`] = { min: 0 };
        model.variables[`z${ti}_${g.key}`] = { benefit: (weights['coverage'] ?? 8) * 4, [`cover${ti}_${g.key}`]: -1 };
        if (model.binaries) model.binaries[`z${ti}_${g.key}`] = true;
      }
      model.constraints[`expA${ti}`] = { max: 0 }; model.constraints[`expB${ti}`] = { max: 0 };
      model.variables[`balance${ti}`] = { benefit: -(weights['expertise'] ?? 5), [`expA${ti}`]: -1, [`expB${ti}`]: -1 };
      people.forEach((p, pi) => {
        const old = previous.find((o) => o.members.some((m) => m.participant.id === p.id));
        const lockedHere = t.locked ? t.members.some((m) => m.participant.id === p.id) : false;
        const lockedElsewhere = old && (old.locked || old.lockedParticipants?.includes(p.id)) && old.id !== t.id;
        if (lockedElsewhere || (t.locked && !lockedHere)) return;
        const name = `x${pi}_${ti}`; const pref = p.projectPreferences.indexOf(t.challenge);
        const coefficients: Record<string, number> = { benefit: 10000 + (old?.id === t.id ? (weights['stability'] ?? 9) * 10 : 0) + (pref >= 0 ? (weights['preferences'] ?? 6) * (3 - Math.min(pref, 2)) : 0) + (ch?.preferredSkills ?? []).filter((s) => skillVector(p).includes(s.toLowerCase())).length * (weights['coverage'] ?? 8), [`p${pi}`]: 1, [`size${ti}`]: 1, venue: 1, [`expA${ti}`]: p.experience === 'expert' ? 1 : p.experience === 'beginner' ? -1 : 0, [`expB${ti}`]: p.experience === 'expert' ? -1 : p.experience === 'beginner' ? 1 : 0 };
        const ci = config.challenges.findIndex((x) => x.name === t.challenge); if (ci >= 0) coefficients[`cap${ci}`] = 1;
        const groups = coveredGroups(classifyRoles(p)); for (const g of groups) coefficients[`cover${ti}_${g}`] = 1;
        (ch?.requiredSkills ?? []).forEach((req, ri) => { coefficients[`req${ti}_${ri}`] = skillVector(p).includes(req.skill.toLowerCase()) ? 1 : 0; });
        if (lockedHere || (old?.id === t.id && old.lockedParticipants?.includes(p.id))) { model.constraints[`lock${pi}`] = { equal: 1 }; coefficients[`lock${pi}`] = 1; }
        model.variables[name] = coefficients; if (model.binaries) model.binaries[name] = true;
      });
      people.forEach((p, pi) => people.forEach((q, qi) => {
        if (qi <= pi || !(p.preferredTeammates.includes(q.name) || q.preferredTeammates.includes(p.name)) || !model.variables[`x${pi}_${ti}`] || !model.variables[`x${qi}_${ti}`]) return;
        const pair = `pair${pi}_${qi}_${ti}`;
        const ca = `${pair}a`; const cb = `${pair}b`;
        model.constraints[ca] = { max: 0 }; model.constraints[cb] = { max: 0 };
        const a = model.variables[`x${pi}_${ti}`]; const b = model.variables[`x${qi}_${ti}`];
        if (a) a[ca] = -1; if (b) b[cb] = -1;
        model.variables[pair] = { benefit: (weights['teammates'] ?? 6) * 5, [ca]: 1, [cb]: 1 }; if (model.binaries) model.binaries[pair] = true;
      }));
    });
    const solution = solver.Solve(model);
    if (!solution.feasible) continue;
    const teams = selected.map((t, ti) => {
      const members = people.filter((_, pi) => Number(solution[`x${pi}_${ti}`] ?? 0) > 0.5).map((participant) => ({ participant, roles: classifyRoles(participant) }));
      return { ...t, ...describeTeam({ challenge: t.challenge, members }, ti, config.minSize), id: t.id, name: t.name };
    });
    const errors = validateTeams(teams, config, people, previous);
    if (errors.length) continue;
    const used = new Set(teams.flatMap((t) => t.members.map((m) => m.participant.id)));
    const unassigned = input.filter((p) => !used.has(p.id)).map((participant) => ({ participant, reason: "No feasible seat within the venue, team-size and mandatory skill limits." }));
    return { teams, unassigned, warnings: unassigned.length ? [`${unassigned.length} eligible participants remain unassigned; no mandatory constraint was relaxed.`] : [] };
  }
  const shortage = config.challenges.flatMap((ch) => (ch.requiredSkills ?? []).filter((r) => people.filter((p) => skillVector(p).includes(r.skill.toLowerCase())).length < r.count).map((r) => `${ch.name}: insufficient ${r.skill} participants for ${r.count} required per team.`));
  return fail([...shortage, 'No feasible assignment meets all mandatory requirements and locks. Review constraints; no fallback has been applied.']);
}
