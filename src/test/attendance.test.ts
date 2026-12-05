import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  attendanceIssues,
  parseAttendanceCsv,
  simulateEventDay,
  skillShortages,
} from "../../n8n/engine/attendance";
import { formTeams, parseParticipantsCsv, selectParticipants } from "../../n8n/engine/matching";
import { attendanceToCsv } from "@/lib/csv-export";
import { DEMO_CONFIG, DEMO_PARTICIPANTS } from "@/lib/demo-data";

const people = DEMO_PARTICIPANTS.slice(0, 5);

describe("attendance import", () => {
  it("matches by participant id or email, never by name", () => {
    const csv = [
      "participant_id,name,email,status",
      `${people[0]!.id},,,checked_in`,
      `,Someone Else,${people[1]!.email.toUpperCase()},checked_in`,
      `,${people[2]!.name},,checked_in`,
      `,,${people[3]!.email},cancelled`,
    ].join("\n");
    const r = parseAttendanceCsv(csv, people);
    expect(r.attendance[people[0]!.id]?.status).toBe("checked_in");
    expect(r.attendance[people[1]!.id]?.status).toBe("checked_in");
    expect(r.attendance[people[2]!.id]).toBeUndefined();
    expect(r.attendance[people[3]!.id]?.status).toBe("cancelled");
    expect(r.unmatched).toHaveLength(1);
  });

  it("prevents duplicate check-ins", () => {
    const csv = [
      "email,status,checked_in_at",
      `${people[0]!.email},checked_in,09:01`,
      `${people[0]!.email},checked_in,09:05`,
    ].join("\n");
    const r = parseAttendanceCsv(csv, people);
    expect(r.matched).toBe(1);
    expect(r.duplicates).toEqual([people[0]!.email]);
    expect(r.attendance[people[0]!.id]?.at).toBe("09:01");
  });

  it("reads a Luma guest export (checked_in column)", () => {
    const luma = readFileSync(path.resolve(__dirname, "../../contracts/fixtures/luma.csv"), "utf8");
    const { participants } = parseParticipantsCsv(luma);
    const r = parseAttendanceCsv(luma, participants);
    expect(Object.keys(r.attendance)).toEqual([participants[0]!.id]);
  });

  it("round-trips its own CSV export", () => {
    const att = {
      [people[0]!.id]: { status: "checked_in" as const, at: "2027-03-13T08:30:00.000Z" },
    };
    expect(parseAttendanceCsv(attendanceToCsv(people, att), people).attendance).toEqual(att);
  });
});

describe("event day", () => {
  const sel = selectParticipants(DEMO_PARTICIPANTS, DEMO_CONFIG.capacity);
  const plan = formTeams(sel.accepted, DEMO_CONFIG);
  const att = simulateEventDay(plan.teams, sel.accepted, DEMO_CONFIG.date);

  it("simulates the same day every time, with no-shows and cancellations", () => {
    expect(simulateEventDay(plan.teams, sel.accepted, DEMO_CONFIG.date)).toEqual(att);
    const statuses = Object.values(att).map((a) => a.status);
    expect(statuses.filter((s) => s === "cancelled")).toHaveLength(2);
    expect(statuses.filter((s) => s === "checked_in").length).toBeLessThan(sel.accepted.length - 2);
  });

  it("names the teams that lost essential people", () => {
    const issues = attendanceIssues(plan.teams, att, DEMO_CONFIG);
    expect(issues.some((i) => /software engineer/.test(i))).toBe(true);
    expect(issues.some((i) => /checked-in participant/.test(i))).toBe(true);
  });

  it("reports expected vs present people per skill", () => {
    const se = skillShortages(plan.teams, sel.accepted, att, DEMO_CONFIG).find(
      (s) => s.label === "Software engineer",
    )!;
    expect(se.present).toBeLessThan(se.expected);
    expect(se.mandatoryNeed).toBe(plan.teams.length);
  });
});
