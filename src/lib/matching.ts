// Deterministic team-matching engine for TeamMatch AI. Pure functions, no randomness.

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
}

export interface Challenge {
  name: string;
  maxTeams: number;
}

export interface EventConfig {
  eventName: string;
  date: string;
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

export function formTeams(accepted: Participant[], config: EventConfig): MatchResult {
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
  const lines = text.split(/\r?\n/).filter((l) => l.trim());
  const errors: string[] = [];
  const header = lines[0];
  if (!header) return { participants: [], errors: ["The file is empty."] };
  const cols = splitCsvLine(header).map((h) => h.toLowerCase().replace(/[^a-z]/g, ""));
  const idx = (...names: string[]) => cols.findIndex((c) => names.includes(c));
  const ix = {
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
      id: `p-${li + 1}`,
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
    });
  });
  return { participants, errors };
}

export const CSV_TEMPLATE =
  "name,email,background,primary_skills,secondary_skills,experience,preferred_role,project_preferences,hackathons,learning_goals,preferred_teammates,confirmed\n" +
  'Anna Berg,anna@example.com,Backend engineer at a fintech,Python;Node,SQL,expert,Developer,Climate AI;HealthTech,4,Learn LLM agents,Erik Lund,yes\n';
