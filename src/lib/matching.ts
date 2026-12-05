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
}

export interface Challenge {
  name: string;
  maxTeams: number;
  description?: string;
  requirements?: Requirement[];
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
  [
    "Software Engineer",
    [
      "software",
      "developer",
      "react",
      "typescript",
      "javascript",
      "backend",
      "frontend",
      "fullstack",
      "full-stack",
      "node",
      "java",
      "go",
      "rust",
      "web",
    ],
  ],
  [
    "AI / ML Engineer",
    [
      "machine learning",
      "ml",
      "ai",
      "llm",
      "pytorch",
      "tensorflow",
      "nlp",
      "computer vision",
      "deep learning",
    ],
  ],
  [
    "Data Scientist",
    ["data", "analytics", "analyst", "sql", "statistics", "pandas", "visualization"],
  ],
  ["UX/UI Designer", ["design", "ux", "ui", "figma", "prototyping", "user research"]],
  ["Product Manager", ["product", "roadmap", "product owner", "strategy"]],
  ["Project Manager", ["project manag", "scrum", "agile", "coordination", "delivery"]],
  ["Founder", ["founder", "entrepreneur", "startup", "ceo"]],
  ["Researcher", ["research", "phd", "domain expert", "academic", "healthcare", "climate"]],
  [
    "Marketing / BizDev",
    ["marketing", "sales", "business development", "bizdev", "growth", "pitch"],
  ],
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
    return (
      (o === "accept" ? 0 : o === "waitlist" ? 2 : 1) * 1e6 + (p.confirmed ? 0 : 1e5) + p.order
    );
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

/** One requirement on a challenge, e.g. "at least 1 software engineer per team". */
export interface Requirement {
  label: string;
  /** A member with any of these roles counts towards the requirement. */
  anyOf: Role[];
  min: number;
  mandatory: boolean;
}

export interface RequirementStatus extends Requirement {
  count: number;
  met: boolean;
}

/** Requirement building blocks offered in the challenge editor. */
export const REQUIREMENT_PRESETS: { label: string; anyOf: Role[] }[] = [
  { label: "Software engineer", anyOf: ["Software Engineer"] },
  { label: "AI / data", anyOf: ["AI / ML Engineer", "Data Scientist"] },
  { label: "Designer", anyOf: ["UX/UI Designer"] },
  { label: "Product / leadership", anyOf: ["Product Manager", "Project Manager", "Founder"] },
  { label: "Business / pitching", anyOf: ["Founder", "Marketing / BizDev"] },
  { label: "Researcher / domain expert", anyOf: ["Researcher"] },
];

export interface Member {
  participant: Participant;
  roles: Role[];
}

export interface Team {
  id: string;
  name: string;
  challenge: string;
  members: Member[];
  coverage: string[];
  missing: string[];
  requirements: RequirementStatus[];
  /** Every mandatory requirement of the challenge is met. */
  mandatoryMet: boolean;
  /** Big enough and meets every mandatory requirement. */
  viable: boolean;
  explanation: string[];
}

export interface Infeasibility {
  message: string;
  suggestions: string[];
}

export interface MatchResult {
  teams: Team[];
  unassigned: { participant: Participant; reason: string }[];
  warnings: string[];
  /** Mandatory requirements that cannot all be met with the people available. */
  infeasible: Infeasibility[];
}

const TEAM_NAMES = [
  "Aurora",
  "Fika",
  "Gamla Stan",
  "Södermalm",
  "Archipelago",
  "Midsummer",
  "Lagom",
  "Norrsken",
  "Djurgården",
  "Kista",
  "Saltsjö",
  "Vasa",
  "Skansen",
  "Mälaren",
  "Ekoln",
  "Birka",
];

/** How many teams fit n people within [min, max]. Returns 0 when impossible. */
export function teamCount(n: number, min: number, max: number): number {
  if (n < min || min < 1 || max < min) return 0;
  const k = Math.ceil(n / max);
  if (k * min <= n) return k;
  return Math.floor(n / min);
}

interface Draft {
  id: string;
  name: string;
  challenge: string;
  members: Member[];
}

interface Ctx {
  config: EventConfig;
  /** Participant id -> team id before reoptimisation; moving someone costs movePenalty. */
  previousTeam?: Map<string, string>;
  movePenalty: number;
}

// Weights of the objective. Mandatory requirements dominate everything else, so
// the search never trades one away for softer goals.
const W = {
  mandatoryMissing: 1000,
  undersized: 400,
  unassigned: 300,
  preferredMissing: 40,
  coverageGroup: 15,
  extraExpert: 8,
  allBeginners: 15,
  sameRole: 6,
  challengePreference: 6,
  teammate: 4,
};

export function requirementsOf(config: EventConfig, challenge: string): Requirement[] {
  return config.challenges.find((c) => c.name === challenge)?.requirements ?? [];
}

const hasAny = (m: Member, roles: Role[]) => roles.some((r) => m.roles.includes(r));

function teamValue(members: Member[], challenge: string, teamId: string, ctx: Ctx): number {
  if (!members.length) return 0;
  const { minSize } = ctx.config;
  let v = 0;
  if (members.length < minSize) v -= W.undersized * (minSize - members.length);
  for (const r of requirementsOf(ctx.config, challenge)) {
    const c = members.filter((m) => hasAny(m, r.anyOf)).length;
    if (c < r.min) v -= (r.mandatory ? W.mandatoryMissing : W.preferredMissing) * (r.min - c);
  }
  const groups = new Set<string>();
  const roleCount = new Map<Role, number>();
  for (const m of members) {
    coveredGroups(m.roles).forEach((g) => groups.add(g));
    for (const r of m.roles) roleCount.set(r, (roleCount.get(r) ?? 0) + 1);
  }
  v += W.coverageGroup * groups.size;
  for (const c of roleCount.values()) if (c > 2) v -= W.sameRole * (c - 2);
  const experts = members.filter((m) => m.participant.experience === "expert").length;
  v -= W.extraExpert * Math.max(0, experts - 1);
  if (members.every((m) => m.participant.experience === "beginner")) v -= W.allBeginners;
  const names = new Set(members.map((m) => m.participant.name.toLowerCase()));
  for (const m of members) {
    const idx = m.participant.projectPreferences.indexOf(challenge);
    if (idx >= 0) v += W.challengePreference - 2 * Math.min(idx, 2);
    for (const pt of m.participant.preferredTeammates)
      if (names.has(pt.toLowerCase())) v += W.teammate;
    const prev = ctx.previousTeam?.get(m.participant.id);
    if (prev !== undefined && prev !== teamId) v -= ctx.movePenalty;
  }
  return v;
}

/**
 * Deterministic local search: repeatedly applies the single best improving
 * change (place a benched person, move one person, swap two people, or swap a
 * benched person in) until nothing improves. A heuristic: good, not provably optimal.
 */
function improve(drafts: Draft[], bench: Member[], ctx: Ctx, maxSteps = 300): void {
  const max = ctx.config.maxSize;
  const val = (d: Draft, members: Member[]) => teamValue(members, d.challenge, d.id, ctx);
  const benchCost = (m: Member) =>
    W.unassigned + (ctx.previousTeam?.has(m.participant.id) ? ctx.movePenalty : 0);
  for (let step = 0; step < maxSteps; step++) {
    const vals = drafts.map((d) => val(d, d.members));
    let bestGain = 1e-9;
    let apply: (() => void) | null = null;
    const consider = (gain: number, fn: () => void) => {
      if (gain > bestGain) {
        bestGain = gain;
        apply = fn;
      }
    };
    drafts.forEach((d, ti) => {
      const without = (i: number) => d.members.filter((_, j) => j !== i);
      bench.forEach((u, bi) => {
        if (d.members.length < max)
          consider(val(d, [...d.members, u]) - vals[ti]! + benchCost(u), () => {
            d.members.push(u);
            bench.splice(bi, 1);
          });
        d.members.forEach((m, mi) =>
          consider(val(d, [...without(mi), u]) - vals[ti]! + benchCost(u) - benchCost(m), () => {
            d.members[mi] = u;
            bench[bi] = m;
          }),
        );
      });
      d.members.forEach((m, mi) => {
        drafts.forEach((e, ei) => {
          if (ei === ti) return;
          if (e.members.length < max)
            consider(
              val(d, without(mi)) + val(e, [...e.members, m]) - vals[ti]! - vals[ei]!,
              () => {
                d.members.splice(mi, 1);
                e.members.push(m);
              },
            );
          if (ei > ti)
            e.members.forEach((n, ni) =>
              consider(
                val(d, [...without(mi), n]) +
                  val(e, [...e.members.filter((_, j) => j !== ni), m]) -
                  vals[ti]! -
                  vals[ei]!,
                () => {
                  d.members[mi] = n;
                  e.members[ni] = m;
                },
              ),
            );
        });
      });
    });
    if (!apply) return;
    (apply as () => void)();
  }
}

function describeTeam(d: Draft, config: EventConfig): Team {
  const have = new Set<string>();
  d.members.forEach((m) => coveredGroups(m.roles).forEach((g) => have.add(g)));
  const coverage = COVERAGE_GROUPS.filter((g) => have.has(g.key)).map((g) => g.label);
  const missing = COVERAGE_GROUPS.filter((g) => !have.has(g.key)).map((g) => g.label);
  const requirements = requirementsOf(config, d.challenge).map((r) => {
    const count = d.members.filter((m) => hasAny(m, r.anyOf)).length;
    return { ...r, count, met: count >= r.min };
  });
  const mandatoryMet = requirements.every((r) => !r.mandatory || r.met);
  const viable = d.members.length >= config.minSize && mandatoryMet;

  const exps = d.members.map((m) => m.participant.experience);
  const experts = exps.filter((e) => e === "expert").length;
  const beginners = exps.filter((e) => e === "beginner").length;
  const prefHits = d.members.filter((m) =>
    m.participant.projectPreferences.includes(d.challenge),
  ).length;
  const explanation: string[] = [];
  const unmet = requirements.filter((r) => r.mandatory && !r.met).map((r) => r.label.toLowerCase());
  if (requirements.some((r) => r.mandatory))
    explanation.push(
      unmet.length
        ? `Missing mandatory: ${unmet.join(", ")}.`
        : "Meets every mandatory requirement.",
    );
  if (d.members.length < config.minSize)
    explanation.push(`Only ${d.members.length} members (minimum ${config.minSize}).`);
  explanation.push(
    coverage.length === COVERAGE_GROUPS.length
      ? "Covers all four core skill areas."
      : `Covers ${coverage.join(", ") || "no core areas"}.`,
  );
  explanation.push(
    `${experts} expert(s), ${d.members.length - experts - beginners} intermediate, ${beginners} beginner(s).`,
  );
  explanation.push(`${prefHits} of ${d.members.length} picked "${d.challenge}" as a preference.`);
  const pairs = d.members.filter((m) =>
    m.participant.preferredTeammates.some((pt) =>
      d.members.some((o) => o.participant.name.toLowerCase() === pt.toLowerCase()),
    ),
  );
  if (pairs.length)
    explanation.push(
      `Keeps requested teammates together: ${pairs.map((p) => p.participant.name.split(" ")[0]).join(", ")}.`,
    );

  return {
    id: d.id,
    name: d.name,
    challenge: d.challenge,
    members: d.members,
    coverage,
    missing,
    requirements,
    mandatoryMet,
    viable,
    explanation,
  };
}

/** Explains mandatory requirements that the available people cannot cover. */
export function analyseFeasibility(
  teams: { challenge: string }[],
  people: Member[],
  config: EventConfig,
  waitlist: Participant[] = [],
): Infeasibility[] {
  const needs = new Map<string, { req: Requirement; teams: number; needed: number }>();
  for (const t of teams)
    for (const r of requirementsOf(config, t.challenge)) {
      if (!r.mandatory) continue;
      const n = needs.get(r.label) ?? { req: r, teams: 0, needed: 0 };
      n.teams++;
      n.needed += r.min;
      needs.set(r.label, n);
    }
  const out: Infeasibility[] = [];
  for (const { req, teams: nTeams, needed } of needs.values()) {
    const have = people.filter((m) => hasAny(m, req.anyOf)).length;
    if (have >= needed) continue;
    const label = req.label.toLowerCase();
    const onWaitlist = waitlist.filter((p) =>
      hasAny({ participant: p, roles: classifyRoles(p) }, req.anyOf),
    ).length;
    const suggestions: string[] = [];
    if (have > 0) suggestions.push(`Reduce the number of teams to ${Math.floor(have / req.min)}.`);
    suggestions.push("Increase the maximum team size, so fewer teams are needed.");
    if (onWaitlist)
      suggestions.push(
        `Invite waitlisted participants with this skill (${onWaitlist} on the waitlist).`,
      );
    suggestions.push(`Change "${req.label}" from mandatory to preferred (needs your approval).`);
    out.push({
      message: `${nTeams} team(s) need at least ${req.min} ${label} each (${needed} in total), but only ${have} ${have === 1 ? "participant has" : "participants have"} that skill.`,
      suggestions,
    });
  }
  return out;
}

const withRoles = (p: Participant): Member => ({ participant: p, roles: classifyRoles(p) });

export function formTeams(
  accepted: Participant[],
  config: EventConfig,
  waitlist: Participant[] = [],
): MatchResult {
  const warnings: string[] = [];
  const { minSize, maxSize } = config;
  const n = accepted.length;
  let k = teamCount(n, minSize, maxSize);

  const challengeSlots: string[] = [];
  for (const c of config.challenges)
    for (let i = 0; i < c.maxTeams; i++) challengeSlots.push(c.name);
  if (config.challenges.length && k > challengeSlots.length) {
    warnings.push(
      `Only ${challengeSlots.length} team slots across challenges, so ${k - challengeSlots.length} team(s) could not be formed.`,
    );
    k = challengeSlots.length;
  }
  if (k === 0) {
    return {
      teams: [],
      unassigned: accepted.map((p) => ({
        participant: p,
        reason: `Not enough participants for a team of at least ${minSize}.`,
      })),
      warnings: [
        ...warnings,
        `Cannot form any team: ${n} accepted participant(s), minimum team size ${minSize}.`,
      ],
      infeasible: [],
    };
  }

  // Assign challenges to team slots by overall demand, one slot per challenge per round.
  const demand = new Map<string, number>();
  for (const p of accepted)
    p.projectPreferences.forEach((c, i) =>
      demand.set(c, (demand.get(c) ?? 0) + (3 - Math.min(i, 2))),
    );
  const byDemand = config.challenges
    .map((c, i) => ({ c, i }))
    .sort((a, b) => (demand.get(b.c.name) ?? 0) - (demand.get(a.c.name) ?? 0) || a.i - b.i);
  const picked: string[] = [];
  for (let round = 0; picked.length < k && round < 100; round++)
    for (const { c } of byDemand) if (picked.length < k && round < c.maxTeams) picked.push(c.name);

  const drafts: Draft[] = Array.from({ length: k }, (_, i) => ({
    id: `team-${i + 1}`,
    name: `Team ${TEAM_NAMES[i % TEAM_NAMES.length] ?? i + 1}`,
    challenge: picked[i] ?? "Open track",
    members: [],
  }));
  const ctx: Ctx = { config, movePenalty: 0 };

  // Seed: rarest skills first, each person to the team that gains most, filling evenly.
  const people = accepted.map(withRoles);
  const groupFreq = new Map<string, number>();
  for (const w of people)
    for (const g of coveredGroups(w.roles)) groupFreq.set(g, (groupFreq.get(g) ?? 0) + 1);
  const rarity = (roles: Role[]) => {
    const gs = [...coveredGroups(roles)];
    return gs.length ? Math.min(...gs.map((g) => groupFreq.get(g) ?? 0)) : 1e4;
  };
  const ordered = [...people].sort(
    (a, b) =>
      rarity(a.roles) - rarity(b.roles) ||
      EXP_SCORE[b.participant.experience] - EXP_SCORE[a.participant.experience] ||
      a.participant.order - b.participant.order,
  );
  const evenCap = Math.min(maxSize, Math.ceil(n / k));
  const bench: Member[] = [];
  for (const w of ordered) {
    let best: Draft | null = null;
    let bestGain = -Infinity;
    for (const d of drafts) {
      if (d.members.length >= evenCap) continue;
      const gain =
        teamValue([...d.members, w], d.challenge, d.id, ctx) -
        teamValue(d.members, d.challenge, d.id, ctx) -
        d.members.length * 20;
      if (gain > bestGain) {
        bestGain = gain;
        best = d;
      }
    }
    if (best) best.members.push(w);
    else bench.push(w);
  }
  improve(drafts, bench, ctx);

  const teams = drafts.map((d) => describeTeam(d, config));
  const unassigned = bench.map((m) => ({
    participant: m.participant,
    reason: "All team seats are full under the current team size limits.",
  }));
  for (const t of teams)
    if (t.members.length < minSize)
      warnings.push(`${t.name} has only ${t.members.length} members (minimum ${minSize}).`);
  if (unassigned.length)
    warnings.push(`${unassigned.length} accepted participant(s) could not be placed in a team.`);
  return {
    teams,
    unassigned,
    warnings,
    infeasible: analyseFeasibility(drafts, people, config, waitlist),
  };
}

/** Re-evaluates teams with only the given people (e.g. those who checked in). */
export function evaluateTeams(
  teams: Team[],
  config: EventConfig,
  presentIds?: Set<string>,
): Team[] {
  return teams.map((t) =>
    describeTeam(
      {
        ...t,
        members: presentIds ? t.members.filter((m) => presentIds.has(m.participant.id)) : t.members,
      },
      config,
    ),
  );
}

export interface Move {
  participant: Participant;
  from: string;
  to: string;
}

export interface ReoptimiseResult extends MatchResult {
  moved: Move[];
  dissolved: string[];
}

/**
 * Repairs existing teams for the people actually present. Starts from the
 * current assignment and charges a penalty per moved person, so it only moves
 * people when that fixes something. Teams too small to save are dissolved.
 */
export function reoptimiseTeams(
  previous: Team[],
  present: Participant[],
  config: EventConfig,
  opts: { movePenalty?: number; waitlist?: Participant[] } = {},
): ReoptimiseResult {
  const presentIds = new Set(present.map((p) => p.id));
  const previousTeam = new Map<string, string>();
  const teamName = new Map<string, string>();
  for (const t of previous) {
    teamName.set(t.id, t.name);
    for (const m of t.members) previousTeam.set(m.participant.id, t.id);
  }
  let drafts: Draft[] = previous
    .map((t) => ({
      id: t.id,
      name: t.name,
      challenge: t.challenge,
      members: t.members.filter((m) => presentIds.has(m.participant.id)),
    }))
    .filter((d) => d.members.length > 0);
  const bench: Member[] = present.filter((p) => !previousTeam.has(p.id)).map(withRoles);
  const ctx: Ctx = { config, previousTeam, movePenalty: opts.movePenalty ?? 30 };

  // Too few people for the current number of teams: dissolve the weakest teams.
  const k = teamCount(present.length, config.minSize, config.maxSize);
  const dissolved: string[] = [];
  while (drafts.length > k) {
    const weakest = [...drafts].sort(
      (a, b) =>
        a.members.length - b.members.length ||
        teamValue(a.members, a.challenge, a.id, ctx) - teamValue(b.members, b.challenge, b.id, ctx),
    )[0]!;
    dissolved.push(
      `${weakest.name} was dissolved: only ${weakest.members.length} member(s) checked in. They were moved to other teams.`,
    );
    bench.push(...weakest.members);
    drafts = drafts.filter((d) => d !== weakest);
  }
  improve(drafts, bench, ctx);

  const teams = drafts.map((d) => describeTeam(d, config));
  const now = new Map<string, string>();
  for (const t of teams) for (const m of t.members) now.set(m.participant.id, t.id);
  const moved: Move[] = [];
  for (const p of present) {
    const from = previousTeam.get(p.id);
    const to = now.get(p.id);
    if (from !== undefined && from !== to)
      moved.push({
        participant: p,
        from: teamName.get(from) ?? from,
        to: to ? (teamName.get(to) ?? to) : "Unassigned",
      });
  }
  const unassigned = bench.map((m) => ({
    participant: m.participant,
    reason: "No team had a free seat that improved the plan.",
  }));
  const warnings = [...dissolved];
  for (const t of teams)
    if (t.members.length < config.minSize)
      warnings.push(`${t.name} has only ${t.members.length} members (minimum ${config.minSize}).`);
  return {
    teams,
    unassigned,
    warnings,
    infeasible: analyseFeasibility(drafts, present.map(withRoles), config, opts.waitlist),
    moved,
    dissolved,
  };
}

export interface PlanStats {
  teams: number;
  viable: number;
  incomplete: number;
  mandatoryMet: number;
  mandatoryTotal: number;
  preferredMet: number;
  preferredTotal: number;
  assigned: number;
}

export function planStats(teams: Team[]): PlanStats {
  const live = teams.filter((t) => t.members.length > 0);
  const reqs = live.flatMap((t) => t.requirements);
  return {
    teams: live.length,
    viable: live.filter((t) => t.viable).length,
    incomplete: live.filter((t) => !t.viable).length,
    mandatoryMet: reqs.filter((r) => r.mandatory && r.met).length,
    mandatoryTotal: reqs.filter((r) => r.mandatory).length,
    preferredMet: reqs.filter((r) => !r.mandatory && r.met).length,
    preferredTotal: reqs.filter((r) => !r.mandatory).length,
    assigned: live.reduce((s, t) => s + t.members.length, 0),
  };
}

/** Mandatory requirements a team misses, as "Team X: label" strings. */
export function unmetMandatory(teams: Team[]): string[] {
  return teams
    .filter((t) => t.members.length)
    .flatMap((t) =>
      t.requirements
        .filter((r) => r.mandatory && !r.met)
        .map((r) => `${t.name}: ${r.label.toLowerCase()}`),
    );
}

export function teamsToCsv(teams: Team[]): string {
  const q = (s: string | number) => `"${String(s).replace(/"/g, '""')}"`;
  const rows = [
    ["team", "challenge", "participant_id", "name", "email", "roles", "experience"].join(","),
  ];
  for (const t of teams)
    for (const m of t.members)
      rows.push(
        [
          t.name,
          t.challenge,
          m.participant.id,
          m.participant.name,
          m.participant.email,
          m.roles.join("; "),
          m.participant.experience,
        ]
          .map(q)
          .join(","),
      );
  return rows.join("\n") + "\n";
}

// ---------- CSV ----------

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

const list = (s: string | undefined) =>
  (s ?? "")
    .split(/[;|]/)
    .map((x) => x.trim())
    .filter(Boolean);

export function parseParticipantsCsv(text: string): {
  participants: Participant[];
  errors: string[];
} {
  const lines = text.split(/\r?\n/).filter((l) => l.trim());
  const errors: string[] = [];
  const header = lines[0];
  if (!header) return { participants: [], errors: ["The file is empty."] };
  const cols = splitCsvLine(header).map((h) => h.toLowerCase().replace(/[^a-z]/g, ""));
  const idx = (...names: string[]) => cols.findIndex((c) => names.includes(c));
  const ix = {
    id: idx("id", "participantid", "uniqueid"),
    name: idx("name", "fullname"),
    first: idx("firstname"),
    last: idx("lastname"),
    approval: idx("approvalstatus"),
    email: idx("email"),
    background: idx("background", "professionalbackground"),
    primary: idx("primaryskills", "skills", "skill"),
    secondary: idx("secondaryskills"),
    experience: idx("experience", "experiencelevel", "technicalexperiencelevel"),
    role: idx("preferredrole", "role"),
    prefs: idx("projectpreferences", "challenges"),
    hack: idx("hackathons", "previoushackathons", "previoushackathonexperience"),
    goals: idx("learninggoals"),
    mates: idx("preferredteammates"),
    confirmed: idx("confirmed", "confirmedattendance", "attendanceconfirmation", "attendance"),
  };
  if (ix.name < 0 && ix.first < 0)
    return { participants: [], errors: ['Missing a "name" column.'] };
  const participants: Participant[] = [];
  lines.slice(1).forEach((line, li) => {
    const c = splitCsvLine(line);
    const get = (i: number) => (i >= 0 ? (c[i] ?? "") : "");
    const name = get(ix.name) || [get(ix.first), get(ix.last)].filter(Boolean).join(" ");
    if (!name) {
      errors.push(`Row ${li + 2}: no name, skipped.`);
      return;
    }
    // Registration platforms (e.g. Luma) export declined guests too; they never get a seat.
    if (/^(declined|rejected)$/i.test(get(ix.approval))) {
      errors.push(`Row ${li + 2}: ${name} was declined, skipped.`);
      return;
    }
    const expRaw = get(ix.experience).toLowerCase();
    const experience: Experience = /expert|senior|advanced|3/.test(expRaw)
      ? "expert"
      : /begin|junior|student|1|none/.test(expRaw)
        ? "beginner"
        : "intermediate";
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
    });
  });
  // Registration platforms can export the same person twice: keep the first.
  const ids = new Set<string>();
  const emails = new Set<string>();
  const unique = participants.filter((p) => {
    const email = p.email.trim().toLowerCase();
    if (ids.has(p.id) || (email && emails.has(email))) {
      errors.push(`Duplicate registration: ${p.name}, skipped.`);
      return false;
    }
    ids.add(p.id);
    if (email) emails.add(email);
    return true;
  });
  return { participants: unique, errors };
}

export const CSV_TEMPLATE =
  "name,email,background,primary_skills,secondary_skills,experience,preferred_role,project_preferences,hackathons,learning_goals,preferred_teammates,confirmed\n" +
  "Anna Berg,anna@example.com,Backend engineer at a fintech,Python;Node,SQL,expert,Developer,Climate AI;HealthTech,4,Learn LLM agents,Erik Lund,yes\n";

/** Writes participants in the registration CSV format that parseParticipantsCsv reads. */
export function participantsToCsv(participants: Participant[]): string {
  const q = (s: string | number) => `"${String(s).replace(/"/g, '""')}"`;
  const rows = [CSV_TEMPLATE.split("\n")[0]!];
  for (const p of participants)
    rows.push(
      [
        p.name,
        p.email,
        p.background,
        p.primarySkills.join(";"),
        p.secondarySkills.join(";"),
        p.experience,
        p.preferredRole,
        p.projectPreferences.join(";"),
        p.hackathons,
        p.learningGoals,
        p.preferredTeammates.join(";"),
        p.confirmed ? "yes" : "no",
      ]
        .map(q)
        .join(","),
    );
  return rows.join("\n") + "\n";
}

// ---------- Validation (used before saving or publishing) ----------

export const normalizeEmail = (email: string) => email.trim().toLowerCase();

/** Settings that make matching impossible or contradictory. */
export function configurationIssues(c: EventConfig): string[] {
  const errors: string[] = [];
  if (c.capacity < 1 || !Number.isInteger(c.capacity))
    errors.push("Venue capacity must be a positive whole number.");
  if (c.minSize < 1 || c.maxSize < c.minSize)
    errors.push("Maximum team size must be at least the minimum team size.");
  if (new Set(c.challenges.map((x) => x.name.trim())).size !== c.challenges.length)
    errors.push("Challenge names must be unique.");
  for (const ch of c.challenges) {
    if (!ch.name.trim()) errors.push("Each challenge needs a name.");
    for (const r of ch.requirements ?? [])
      if (r.mandatory && r.min > c.maxSize)
        errors.push(
          `${ch.name}: ${r.min} × ${r.label.toLowerCase()} cannot fit in a team of ${c.maxSize}.`,
        );
  }
  return errors;
}

/** Hard-constraint check for a set of teams; empty when everything holds. */
export function validateTeams(teams: Team[], c: EventConfig, allowed: Participant[]): string[] {
  const errors = configurationIssues(c);
  const seen = new Set<string>();
  const eligible = new Set(allowed.map((p) => p.id));
  if (teams.reduce((n, t) => n + t.members.length, 0) > c.capacity)
    errors.push("Team assignments exceed venue capacity.");
  for (const t of teams) {
    if (t.members.length < c.minSize || t.members.length > c.maxSize)
      errors.push(`${t.name}: ${t.members.length} members, requires ${c.minSize}–${c.maxSize}.`);
    if (c.challenges.length && !c.challenges.some((x) => x.name === t.challenge))
      errors.push(`${t.name}: unknown challenge.`);
    for (const m of t.members) {
      if (seen.has(m.participant.id))
        errors.push(`${m.participant.name}: assigned to multiple teams.`);
      if (!eligible.has(m.participant.id))
        errors.push(`${m.participant.name}: not eligible for assignment.`);
      seen.add(m.participant.id);
    }
    for (const r of requirementsOf(c, t.challenge)) {
      if (!r.mandatory) continue;
      const count = t.members.filter((m) =>
        hasAny({ participant: m.participant, roles: classifyRoles(m.participant) }, r.anyOf),
      ).length;
      if (count < r.min)
        errors.push(`${t.name}: missing ${r.min - count} ${r.label.toLowerCase()}.`);
    }
  }
  for (const ch of c.challenges)
    if (teams.filter((t) => t.challenge === ch.name).length > ch.maxTeams)
      errors.push(`${ch.name}: more teams than allowed.`);
  return [...new Set(errors)];
}

/** Re-describes saved teams with the current participant records and settings. */
export function refreshTeams(
  teams: Team[],
  participants: Participant[],
  config: EventConfig,
): Team[] {
  const byId = new Map(participants.map((p) => [p.id, p]));
  return teams.map((t) =>
    describeTeam(
      {
        id: t.id,
        name: t.name,
        challenge: t.challenge,
        members: t.members.map((m) => {
          const p = byId.get(m.participant.id) ?? m.participant;
          return { participant: p, roles: classifyRoles(p) };
        }),
      },
      config,
    ),
  );
}
