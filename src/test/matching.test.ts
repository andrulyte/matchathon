import { describe, expect, it } from "vitest";
import {
  classifyRoles,
  formTeams,
  parseParticipantsCsv,
  participantsToCsv,
  planStats,
  reoptimiseTeams,
  selectParticipants,
  teamCount,
  teamsToCsv,
  unmetMandatory,
} from "@/lib/matching";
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
    const last = SAMPLE_PARTICIPANTS.at(-1)!;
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
    const anna = SAMPLE_PARTICIPANTS[0]!;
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
