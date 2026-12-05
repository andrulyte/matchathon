// Client for the Matchathon engine in n8n (n8n/matchathon.workflow.json).
// All matching runs in n8n: the app sends a request per operation and checks
// the answer here before using it. There is no local fallback.
// Plain TypeScript with no React imports, so a SvelteKit version can use it unchanged.
import type {
  EngineOperation,
  EngineRequests,
  EngineResponses,
  Experience,
  Participant,
  ParticipantImport,
} from "./types";

export type { ParticipantImport };

const EXPERIENCE: Experience[] = ["beginner", "intermediate", "expert"];

/**
 * The engine's base URL, without the operation, for example
 * https://you.app.n8n.cloud/webhook/matchathon. Null when not configured.
 */
export function n8nEngineUrl(env: Record<string, unknown> = import.meta.env): string | null {
  const v = env["VITE_N8N_URL"];
  return typeof v === "string" && v.trim() ? v.trim().replace(/\/+$/, "") : null;
}

const strings = (v: unknown): string[] =>
  Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : [];
const str = (v: unknown): string => (typeof v === "string" ? v : "");

/** Checks one participant from n8n against the contract; null if unusable. */
export function toParticipant(v: unknown): Participant | null {
  if (!v || typeof v !== "object") return null;
  const o = v as Record<string, unknown>;
  const name = str(o["name"]).trim();
  if (!name || typeof o["id"] !== "string") return null;
  const exp = o["experience"];
  return {
    id: o["id"],
    name,
    email: str(o["email"]),
    background: str(o["background"]),
    primarySkills: strings(o["primarySkills"]),
    secondarySkills: strings(o["secondarySkills"]),
    experience: EXPERIENCE.includes(exp as Experience) ? (exp as Experience) : "intermediate",
    preferredRole: str(o["preferredRole"]),
    projectPreferences: strings(o["projectPreferences"]),
    hackathons: typeof o["hackathons"] === "number" ? o["hackathons"] : 0,
    learningGoals: str(o["learningGoals"]),
    preferredTeammates: strings(o["preferredTeammates"]),
    confirmed: o["confirmed"] === true,
    order: typeof o["order"] === "number" ? o["order"] : 0,
  };
}

/** Validates a participant import; invalid records are dropped and reported. */
export function toParticipantImport(v: unknown): ParticipantImport {
  const o = (v && typeof v === "object" ? v : {}) as Record<string, unknown>;
  const raw = Array.isArray(o["participants"]) ? o["participants"] : [];
  const participants = raw.map(toParticipant).filter((p): p is Participant => p !== null);
  const errors = strings(o["errors"]);
  const dropped = raw.length - participants.length;
  if (dropped) errors.push(`${dropped} record(s) from n8n were not valid and were skipped.`);
  return { participants, errors };
}

type Kind = "array" | "object" | "number";

/** Fields each response must have, by dotted path. */
const SHAPES: Record<Exclude<EngineOperation, "participants">, Record<string, Kind>> = {
  plan: {
    roles: "object",
    "selection.accepted": "array",
    "selection.waitlist": "array",
    "selection.reasons": "object",
    "plan.teams": "array",
    "plan.unassigned": "array",
    "plan.warnings": "array",
    "plan.infeasible": "array",
    "stats.teams": "number",
    configIssues: "array",
    "network.nodes": "array",
    "network.edges": "array",
    "network.communities": "array",
  },
  attendance: {
    attendance: "object",
    matched: "number",
    unmatched: "array",
    duplicates: "array",
    errors: "array",
  },
  simulate: { attendance: "object" },
  "event-day": { issues: "array", shortages: "array", "stats.teams": "number" },
  reoptimise: {
    before: "array",
    "result.teams": "array",
    "result.moved": "array",
    "result.dissolved": "array",
    "result.infeasible": "array",
    "beforeStats.teams": "number",
    "afterStats.teams": "number",
    remaining: "array",
  },
};

function kindOf(v: unknown): Kind | null {
  if (Array.isArray(v)) return "array";
  if (typeof v === "number") return "number";
  return v && typeof v === "object" ? "object" : null;
}

/** Returns the response typed, or throws naming the fields that are wrong. */
export function checkResponse<O extends EngineOperation>(op: O, v: unknown): EngineResponses[O] {
  if (op === "participants") return toParticipantImport(v) as EngineResponses[O];
  const wrong = Object.entries(SHAPES[op as Exclude<O, "participants">]).filter(
    ([p, kind]) =>
      kindOf(p.split(".").reduce<unknown>((o, k) => (o as Record<string, unknown>)?.[k], v)) !==
      kind,
  );
  if (wrong.length)
    throw new Error(
      `n8n answered "${op}" in an unexpected shape (${wrong.map(([p]) => p).join(", ")}). ` +
        "Is the workflow up to date?",
    );
  return v as EngineResponses[O];
}

/** Calls one engine operation in n8n. */
export async function callEngine<O extends EngineOperation>(
  baseUrl: string,
  op: O,
  request: EngineRequests[O],
  fetchFn: typeof fetch = fetch,
): Promise<EngineResponses[O]> {
  let res: Response;
  try {
    res = await fetchFn(`${baseUrl}/${op}`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify(request),
    });
  } catch {
    throw new Error("Could not reach n8n. Is the Matchathon workflow active?");
  }
  const body: unknown = await res.json().catch(() => null);
  const message =
    body && typeof body === "object"
      ? str((body as Record<string, unknown>)["error"]) ||
        str((body as Record<string, unknown>)["message"])
      : "";
  if (!res.ok) throw new Error(message ? `n8n: ${message}` : `n8n answered ${res.status}.`);
  if (message && (body as Record<string, unknown>)["error"] !== undefined)
    throw new Error(`n8n: ${message}`);
  return checkResponse(op, body);
}

/** A bound client: engine.call("plan", {...}). */
export function engineClient(baseUrl: string, fetchFn: typeof fetch = (...a) => fetch(...a)) {
  return {
    url: baseUrl,
    call: <O extends EngineOperation>(op: O, request: EngineRequests[O]) =>
      callEngine(baseUrl, op, request, fetchFn),
  };
}

export type EngineClient = ReturnType<typeof engineClient>;
