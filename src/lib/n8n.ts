// Client for the n8n import workflow in n8n/matchathon-import.workflow.json.
// Plain TypeScript with no React imports, so a SvelteKit version can use it unchanged.
import type { Experience, Participant } from "./matching";

export interface ParticipantImport {
  participants: Participant[];
  errors: string[];
}

const EXPERIENCE: Experience[] = ["beginner", "intermediate", "expert"];

/** The n8n webhook URL, or null when CSVs are parsed in the browser instead. */
export function n8nImportUrl(env: Record<string, unknown> = import.meta.env): string | null {
  const v = env["VITE_N8N_IMPORT_URL"];
  return typeof v === "string" && v.trim() ? v.trim() : null;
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

/** Validates the workflow's response; invalid records are dropped and reported. */
export function toParticipantImport(v: unknown): ParticipantImport {
  const o = (v && typeof v === "object" ? v : {}) as Record<string, unknown>;
  const raw = Array.isArray(o["participants"]) ? o["participants"] : [];
  const participants = raw.map(toParticipant).filter((p): p is Participant => p !== null);
  const errors = strings(o["errors"]);
  const dropped = raw.length - participants.length;
  if (dropped) errors.push(`${dropped} record(s) from n8n were not valid and were skipped.`);
  return { participants, errors };
}

/** Sends a CSV to the n8n workflow and returns the processed participants. */
export async function processCsvWithN8n(
  url: string,
  csv: string,
  filename: string,
  fetchFn: typeof fetch = fetch,
): Promise<ParticipantImport> {
  let res: Response;
  try {
    res = await fetchFn(url, {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify({ csv, filename }),
    });
  } catch {
    throw new Error("Could not reach n8n. Is the workflow active?");
  }
  const body: unknown = await res.json().catch(() => null);
  if (!res.ok) {
    const msg =
      body && typeof body === "object" ? str((body as Record<string, unknown>)["message"]) : "";
    throw new Error(msg ? `n8n: ${msg}` : `n8n answered ${res.status}.`);
  }
  return toParticipantImport(body);
}
