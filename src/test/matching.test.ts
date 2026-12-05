import { describe, expect, it } from "vitest";
import { classifyRoles, formTeams, selectParticipants, teamCount } from "@/lib/matching";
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
    expect(classifyRoles({ ...anna, primarySkills: ["Python", "Figma"] })).toEqual(expect.arrayContaining(["Software Engineer", "UX/UI Designer"]));
  });
});
