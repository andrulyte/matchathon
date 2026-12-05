// CSV downloads: formatting of data the app already holds. No matching logic.
import type { Attendance, Participant, Team } from "./types";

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

export function attendanceToCsv(participants: Participant[], attendance: Attendance): string {
  const q = (s: string) => `"${s.replace(/"/g, '""')}"`;
  const rows = ["participant_id,email,status,checked_in_at"];
  for (const p of participants) {
    const r = attendance[p.id];
    rows.push([p.id, p.email, r?.status ?? "not_checked_in", r?.at ?? ""].map(q).join(","));
  }
  return rows.join("\n") + "\n";
}
