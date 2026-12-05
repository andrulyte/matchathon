// Shared types: the contract between the app and the n8n engine.
// The engine (n8n/engine/, built into n8n/matchathon.workflow.json) produces
// these shapes and the app (src/lib/n8n.ts) checks them. Types and constants only.

// ---------- Participants and event ----------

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

export interface SelectionResult {
  accepted: Participant[];
  waitlist: { participant: Participant; reason: string }[];
  reasons: Record<string, string>;
}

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

export interface Move {
  participant: Participant;
  from: string;
  to: string;
}

export interface ReoptimiseResult extends MatchResult {
  moved: Move[];
  dissolved: string[];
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

// ---------- Attendance ----------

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

export interface SkillShortage {
  label: string;
  expected: number;
  present: number;
  /** People needed to give every team its mandatory share of this skill. */
  mandatoryNeed: number;
}

// ---------- Skill network ----------

export interface NetNode {
  id: string;
  participant: Participant;
  roles: Role[];
  /** Index into communities. */
  community: number;
  /** Sum of similarity weights in the layout graph. */
  strength: number;
  x: number;
  y: number;
}

export interface NetEdge {
  source: number;
  target: number;
  weight: number;
}

export interface Community {
  id: number;
  label: string;
  size: number;
}

export interface SkillNetwork {
  nodes: NetNode[];
  /** Every pair with similarity > 0, strongest first. Filter by weight to display. */
  edges: NetEdge[];
  communities: Community[];
  width: number;
  height: number;
}

// ---------- n8n engine operations ----------
// One webhook per operation: POST <VITE_N8N_URL>/<operation> with the request
// as JSON body. Every response is either the result or { error: string }.

export interface ParticipantImport {
  participants: Participant[];
  errors: string[];
}

export interface EngineRequests {
  /** Read a registration CSV (template or Luma guest export). */
  participants: { csv: string; filename?: string };
  /** Select who gets a seat, form teams and build the skill network. */
  plan: {
    config: EventConfig;
    participants: Participant[];
    overrides: Record<string, "accept" | "waitlist">;
  };
  /** Read an attendance CSV, matched by participant id or email. */
  attendance: { csv: string; participants: Participant[] };
  /** A reproducible event day with no-shows and cancellations. */
  simulate: { teams: Team[]; accepted: Participant[]; date: string };
  /** What attendance has broken in the current teams. */
  "event-day": {
    teams: Team[];
    accepted: Participant[];
    attendance: Attendance;
    config: EventConfig;
  };
  /** Repair the teams for the people checked in. */
  reoptimise: {
    teams: Team[];
    accepted: Participant[];
    waitlist: Participant[];
    attendance: Attendance;
    config: EventConfig;
  };
}

export interface PlanResponse {
  /** Classified roles per participant id. */
  roles: Record<string, Role[]>;
  selection: SelectionResult;
  plan: MatchResult;
  stats: PlanStats;
  configIssues: string[];
  network: SkillNetwork;
}

export interface EventDayResponse {
  issues: string[];
  shortages: SkillShortage[];
  /** Statistics of the teams counting checked-in people only. */
  stats: PlanStats;
}

export interface ReoptimiseResponse {
  /** The current teams, counting checked-in people only. */
  before: Team[];
  result: ReoptimiseResult;
  beforeStats: PlanStats;
  afterStats: PlanStats;
  /** Mandatory requirements still unmet after reoptimising. */
  remaining: string[];
}

export interface EngineResponses {
  participants: ParticipantImport;
  plan: PlanResponse;
  attendance: AttendanceImport;
  simulate: { attendance: Attendance };
  "event-day": EventDayResponse;
  reoptimise: ReoptimiseResponse;
}

export type EngineOperation = keyof EngineRequests;

export const ENGINE_OPERATIONS: EngineOperation[] = [
  "participants",
  "plan",
  "attendance",
  "simulate",
  "event-day",
  "reoptimise",
];
