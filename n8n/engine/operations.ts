// The engine's operations, one per n8n webhook. Each takes the webhook's JSON
// body and returns the response, in the shapes of EngineRequests and
// EngineResponses in src/lib/types.ts. Throwing an Error answers { error }.
import type {
  EngineRequests as Req,
  EngineResponses as Res,
  Participant,
} from "../../src/lib/types";
import {
  attendanceIssues,
  parseAttendanceCsv,
  simulateEventDay,
  skillShortages,
} from "./attendance";
import {
  classifyRoles,
  configurationIssues,
  evaluateTeams,
  formTeams,
  parseParticipantsCsv,
  planStats,
  reoptimiseTeams,
  selectParticipants,
  unmetMandatory,
} from "./matching";
import { buildSkillNetwork } from "./network";

function need<T>(body: unknown, ...keys: string[]): T {
  if (!body || typeof body !== "object") throw new Error("Send a JSON body.");
  const missing = keys.filter((k) => (body as Record<string, unknown>)[k] == null);
  if (missing.length) throw new Error(`Missing in request: ${missing.join(", ")}.`);
  return body as T;
}

const checkedIn = (attendance: Req["event-day"]["attendance"]) =>
  new Set(Object.keys(attendance).filter((id) => attendance[id]?.status === "checked_in"));

export function participants(body: unknown): Res["participants"] {
  const b = (body ?? {}) as Partial<Req["participants"]>;
  return parseParticipantsCsv(String(b.csv ?? ""));
}

export function plan(body: unknown): Res["plan"] {
  const b = need<Req["plan"]>(body, "config", "participants");
  const selection = selectParticipants(b.participants, b.config.capacity, b.overrides ?? {});
  const waitlist = selection.waitlist.map((w) => w.participant);
  const result = formTeams(selection.accepted, b.config, waitlist);
  return {
    roles: Object.fromEntries(b.participants.map((p) => [p.id, classifyRoles(p)])),
    selection,
    plan: result,
    stats: planStats(result.teams),
    configIssues: configurationIssues(b.config),
    network: buildSkillNetwork(b.participants),
  };
}

export function attendance(body: unknown): Res["attendance"] {
  const b = need<Req["attendance"]>(body, "participants");
  return parseAttendanceCsv(String(b.csv ?? ""), b.participants);
}

export function simulate(body: unknown): Res["simulate"] {
  const b = need<Req["simulate"]>(body, "teams", "accepted", "date");
  return { attendance: simulateEventDay(b.teams, b.accepted, b.date) };
}

export function eventDay(body: unknown): Res["event-day"] {
  const b = need<Req["event-day"]>(body, "teams", "accepted", "attendance", "config");
  return {
    issues: attendanceIssues(b.teams, b.attendance, b.config),
    shortages: skillShortages(b.teams, b.accepted, b.attendance, b.config),
    stats: planStats(evaluateTeams(b.teams, b.config, checkedIn(b.attendance))),
  };
}

export function reoptimise(body: unknown): Res["reoptimise"] {
  const b = need<Req["reoptimise"]>(body, "teams", "accepted", "attendance", "config");
  const present = checkedIn(b.attendance);
  const before = evaluateTeams(b.teams, b.config, present);
  const people: Participant[] = b.accepted.filter((p) => present.has(p.id));
  const result = reoptimiseTeams(b.teams, people, b.config, { waitlist: b.waitlist ?? [] });
  return {
    before,
    result,
    beforeStats: planStats(before),
    afterStats: planStats(result.teams),
    remaining: unmetMandatory(result.teams),
  };
}

/** Webhook path (after the base URL) → exported function above. */
export const OPERATION_EXPORTS = {
  participants: "participants",
  plan: "plan",
  attendance: "attendance",
  simulate: "simulate",
  "event-day": "eventDay",
  reoptimise: "reoptimise",
} as const;
