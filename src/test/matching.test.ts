import { describe, expect, it } from "vitest";
import {
  classifyRoles,
  formTeams,
  parseParticipantsCsv,
  planStats,
  reoptimiseTeams,
  selectParticipants,
  teamCount,
  configurationIssues,
  refreshTeams,
  unmetMandatory,
  validateTeams,
} from "../../n8n/engine/matching";
import { participantsToCsv, teamsToCsv } from "@/lib/csv-export";
import { demoEvent, eventDataSchema, withStoredAttendance } from "@/lib/event-model";
import { DEMO_CONFIG, DEMO_PARTICIPANTS } from "@/lib/demo-data";
import { DEFAULT_CONFIG, SAMPLE_PARTICIPANTS } from "@/lib/sample-data";

describe("team matching", () => {
  it("never accepts more people than the venue holds", () => {
    const r = selectParticipants(SAMPLE_PARTICIPANTS, 20);
    expect(r.accepted).toHaveLength(20);
    expect(r.waitlist).toHaveLength(SAMPLE_PARTICIPANTS.length - 20);
  });

  it("gives confirmed participants seats before unconfirmed ones", () => {
    const r = selectParticipants(SAMPLE_PARTICIPANTS, 20);
    expect(r.accepted.every((p) => p.confirmed)).toBe(true);
  });

  it("explains every waitlist decision and honours organiser overrides", () => {
    const last = SAMPLE_PARTICIPANTS.at(-1);
    if (!last) throw new Error("Missing fixture");
    const r = selectParticipants(SAMPLE_PARTICIPANTS, 20, { [last.id]: "accept" });
    expect(r.accepted.map((p) => p.id)).toContain(last.id);
    expect(r.waitlist.every((w) => w.reason.length > 0)).toBe(true);
  });

  it("keeps every team within min and max size and assigns each person once", () => {
    const { accepted } = selectParticipants(SAMPLE_PARTICIPANTS, 28);
    const { teams } = formTeams(accepted, DEFAULT_CONFIG);
    const ids = teams.flatMap((t) => t.members.map((m) => m.participant.id));
    expect(new Set(ids).size).toBe(ids.length);
    for (const t of teams) {
      expect(t.members.length).toBeGreaterThanOrEqual(4);
      expect(t.members.length).toBeLessThanOrEqual(5);
    }
  });

  it("reports when no team can be formed", () => {
    const r = formTeams(SAMPLE_PARTICIPANTS.slice(0, 3), DEFAULT_CONFIG);
    expect(r.teams).toHaveLength(0);
    expect(r.warnings.length).toBeGreaterThan(0);
  });

  it("computes team counts within size bounds", () => {
    expect(teamCount(28, 4, 5)).toBe(6);
    expect(teamCount(3, 4, 5)).toBe(0);
  });

  it("gives people with several skills several roles", () => {
    const anna = SAMPLE_PARTICIPANTS[0];
    if (!anna) throw new Error("Missing fixture");
    expect(classifyRoles(anna)).toContain("Software Engineer");
    expect(classifyRoles({ ...anna, primarySkills: ["Python", "Figma"] })).toEqual(
      expect.arrayContaining(["Software Engineer", "UX/UI Designer"]),
    );
  });
});

describe("constraint-based teams (demo event)", () => {
  const sel = selectParticipants(DEMO_PARTICIPANTS, DEMO_CONFIG.capacity);
  const plan = formTeams(sel.accepted, DEMO_CONFIG);
  const ids = (teams: { members: { participant: { id: string } }[] }[]) =>
    teams.flatMap((t) => t.members.map((m) => m.participant.id));

  it("never exceeds venue capacity and assigns each person at most once", () => {
    expect(sel.accepted.length).toBeLessThanOrEqual(DEMO_CONFIG.capacity);
    const all = ids(plan.teams);
    expect(new Set(all).size).toBe(all.length);
  });

  it("meets every mandatory requirement when enough skills exist", () => {
    expect(plan.infeasible).toEqual([]);
    expect(unmetMandatory(plan.teams)).toEqual([]);
    for (const t of plan.teams) {
      expect(t.members.length).toBeGreaterThanOrEqual(DEMO_CONFIG.minSize);
      expect(t.members.length).toBeLessThanOrEqual(DEMO_CONFIG.maxSize);
    }
  });

  it("respects challenge capacities", () => {
    for (const c of DEMO_CONFIG.challenges)
      expect(plan.teams.filter((t) => t.challenge === c.name).length).toBeLessThanOrEqual(
        c.maxTeams,
      );
  });

  it("is deterministic", () => {
    expect(ids(formTeams(sel.accepted, DEMO_CONFIG).teams)).toEqual(ids(plan.teams));
  });

  it("explains infeasible mandatory requirements instead of silently violating them", () => {
    const noEngineers = sel.accepted.filter((p) => !classifyRoles(p).includes("Software Engineer"));
    const r = formTeams(noEngineers.slice(0, 20), DEMO_CONFIG);
    expect(r.infeasible[0]?.message).toMatch(/need at least 1 software engineer/);
    expect(r.infeasible[0]?.suggestions.some((s) => /mandatory to preferred/.test(s))).toBe(true);
    expect(unmetMandatory(r.teams).length).toBeGreaterThan(0);
  });

  it("reoptimises with checked-in people only, moving few people", () => {
    const absent = new Set([
      plan.teams[0]!.members[0]!.participant.id,
      plan.teams[1]!.members[0]!.participant.id,
    ]);
    const present = sel.accepted.filter((p) => !absent.has(p.id));
    const r = reoptimiseTeams(plan.teams, present, DEMO_CONFIG);
    const assigned = ids(r.teams);
    expect(assigned.some((id) => absent.has(id))).toBe(false);
    expect(new Set(assigned).size).toBe(assigned.length);
    expect(assigned.length + r.unassigned.length).toBe(present.length);
    expect(r.moved.length).toBeLessThan(present.length / 2);
  });

  it("does not move anyone when nothing changed", () => {
    expect(reoptimiseTeams(plan.teams, sel.accepted, DEMO_CONFIG).moved).toEqual([]);
  });

  it("dissolves a team that is too small to save and reports it", () => {
    const gone = new Set(plan.teams[0]!.members.slice(0, 4).map((m) => m.participant.id));
    gone.add(plan.teams[1]!.members[0]!.participant.id);
    gone.add(plan.teams[2]!.members[0]!.participant.id);
    const present = sel.accepted.filter((p) => !gone.has(p.id));
    const r = reoptimiseTeams(plan.teams, present, DEMO_CONFIG);
    expect(r.teams.length).toBe(teamCount(present.length, 4, 5));
    expect(r.dissolved.length).toBeGreaterThan(0);
  });

  it("compares plans with transparent counts", () => {
    const s = planStats(plan.teams);
    expect(s).toMatchObject({ teams: plan.teams.length, viable: plan.teams.length, assigned: 50 });
    expect(s.mandatoryMet).toBe(s.mandatoryTotal);
  });

  it("exports teams as CSV, one row per member", () => {
    const csv = teamsToCsv(plan.teams);
    expect(csv.trim().split("\n")).toHaveLength(1 + 50);
    expect(csv.split("\n")[0]).toBe("team,challenge,participant_id,name,email,roles,experience");
  });

  it("round-trips participants through the registration CSV", () => {
    const parsed = parseParticipantsCsv(participantsToCsv(DEMO_PARTICIPANTS));
    expect(parsed.errors).toEqual([]);
    expect(parsed.participants.map(({ id: _id, ...p }) => p)).toEqual(
      DEMO_PARTICIPANTS.map(({ id: _id, ...p }) => p),
    );
  });
});

// Checks carried over from the parallel editor session (validation, event model, demo size).
describe("validation and saved events", () => {
  it("demo has 60 registrations and accepts exactly 50 with ten waitlisted", () => {
    const s = selectParticipants(DEMO_PARTICIPANTS, 50);
    expect(s.accepted).toHaveLength(50);
    expect(s.waitlist).toHaveLength(10);
  });

  it("validateTeams accepts the generated demo teams", () => {
    const p = selectParticipants(DEMO_PARTICIPANTS, 50).accepted;
    const r = formTeams(p, DEMO_CONFIG);
    expect(r.teams).toHaveLength(10);
    expect(validateTeams(r.teams, DEMO_CONFIG, p)).toEqual([]);
  });

  it("validateTeams reports broken hard constraints", () => {
    const p = selectParticipants(DEMO_PARTICIPANTS, 50).accepted;
    const [a, b] = formTeams(p, DEMO_CONFIG).teams;
    const other = a!.members.find((m) => !m.roles.includes("Software Engineer"))!;
    const dup = { ...b!, members: [...b!.members, other] };
    const noEngineer = {
      ...a!,
      members: a!.members.filter((m) => !m.roles.includes("Software Engineer")),
    };
    const errors = validateTeams(
      [noEngineer, dup],
      DEMO_CONFIG,
      p.filter((x) => x.id !== other.participant.id),
    );
    expect(errors.join(" ")).toMatch(/assigned to multiple teams/);
    expect(errors.join(" ")).toMatch(/missing 1 software engineer/);
    expect(errors.join(" ")).toMatch(/not eligible/);
  });

  it("flags contradictory settings", () => {
    const c = { ...DEMO_CONFIG, minSize: 6, maxSize: 4 };
    expect(configurationIssues(c).join(" ")).toMatch(/at least the minimum/);
  });

  it("refreshTeams re-describes saved teams with current data", () => {
    const p = selectParticipants(DEMO_PARTICIPANTS, 50).accepted;
    const teams = formTeams(p, DEMO_CONFIG).teams;
    expect(refreshTeams(teams, DEMO_PARTICIPANTS, DEMO_CONFIG).map((t) => t.viable)).toEqual(
      teams.map((t) => t.viable),
    );
  });

  it("saved event data round-trips through the schema", () => {
    const p = selectParticipants(DEMO_PARTICIPANTS, 50).accepted;
    const data = { ...demoEvent(), teams: formTeams(p, DEMO_CONFIG).teams };
    const parsed = eventDataSchema.parse(JSON.parse(JSON.stringify(data)));
    expect(parsed.teams).toHaveLength(10);
    const stored = withStoredAttendance({
      ...parsed,
      attendance: { [p[0]!.id]: { status: "checked_in" } },
    });
    expect(stored.participants.find((x) => x.id === p[0]!.id)?.attendance).toBe("checked-in");
    expect(stored.participants.find((x) => x.id === p[1]!.id)?.attendance).toBe("expected");
  });

  it("reads a participant id column and skips duplicate registrations", () => {
    const csv = "id,name,email\nr-7,Ada,ada@example.com\nr-8,Ada Again,ADA@example.com";
    const r = parseParticipantsCsv(csv);
    expect(r.participants.map((x) => x.id)).toEqual(["r-7"]);
    expect(r.errors).toEqual(["Duplicate registration: Ada Again, skipped."]);
  });
});
