// Saved event format: one JSON document per event in the `events` table.
// Shapes follow src/lib/matching.ts and src/lib/attendance.ts.
import { z } from "zod";
import type { Attendance } from "./attendance";
import { DEMO_CONFIG, DEMO_PARTICIPANTS } from "./demo-data";
import { ROLES, type EventConfig, type Participant, type Team } from "./matching";

/** Attendance as the participant portal (SQL) reads it from each participant. */
export type StoredAttendance = "expected" | "checked-in" | "cancelled";

export interface EventData {
  config: EventConfig;
  participants: (Participant & { attendance?: StoredAttendance })[];
  teams: Team[];
  overrides: Record<string, "accept" | "waitlist">;
  attendance: Attendance | null;
  integrations: Record<string, string>;
  demo: boolean;
}

const role = z.enum(ROLES);
const person = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  email: z.string(),
  background: z.string(),
  primarySkills: z.array(z.string()),
  secondarySkills: z.array(z.string()),
  experience: z.enum(["beginner", "intermediate", "expert"]),
  preferredRole: z.string(),
  projectPreferences: z.array(z.string()),
  hackathons: z.number(),
  learningGoals: z.string(),
  preferredTeammates: z.array(z.string()),
  confirmed: z.boolean(),
  order: z.number(),
  attendance: z.enum(["expected", "checked-in", "cancelled"]).optional(),
});
const requirement = z.object({
  label: z.string().min(1),
  anyOf: z.array(role).min(1),
  min: z.number().int().min(1),
  mandatory: z.boolean(),
});
const config = z.object({
  eventName: z.string().min(1),
  date: z.string(),
  capacity: z.number().int().min(1).max(10000),
  minSize: z.number().int().min(1),
  maxSize: z.number().int().min(1),
  challenges: z.array(
    z.object({
      name: z.string().min(1),
      maxTeams: z.number().int().min(0),
      description: z.string().optional(),
      requirements: z.array(requirement).optional(),
    }),
  ),
});
const team = z.object({
  id: z.string(),
  name: z.string(),
  challenge: z.string(),
  members: z.array(z.object({ participant: person, roles: z.array(role) })),
  coverage: z.array(z.string()),
  missing: z.array(z.string()),
  requirements: z.array(requirement.extend({ count: z.number(), met: z.boolean() })),
  mandatoryMet: z.boolean(),
  viable: z.boolean(),
  explanation: z.array(z.string()),
});
const attendanceRecord = z.object({
  status: z.enum(["checked_in", "cancelled"]),
  at: z.string().optional(),
});

export const eventDataSchema = z
  .object({
    config,
    participants: z.array(person),
    teams: z.array(team),
    overrides: z.record(z.string(), z.enum(["accept", "waitlist"])),
    attendance: z.record(z.string(), attendanceRecord).nullable().default(null),
    integrations: z.record(z.string(), z.string()),
    demo: z.boolean(),
  })
  .transform((data) => data as EventData);

/** Copies the attendance map onto participants, where the participant portal reads it. */
export function withStoredAttendance(data: EventData): EventData {
  const a = data.attendance;
  return {
    ...data,
    participants: data.participants.map((p) => ({
      ...p,
      attendance: !a
        ? "expected"
        : a[p.id]?.status === "checked_in"
          ? "checked-in"
          : a[p.id]?.status === "cancelled"
            ? "cancelled"
            : "expected",
    })),
  };
}

export const emptyEvent = (): EventData => ({
  config: {
    eventName: "Untitled hackathon",
    date: "2027-02-13",
    capacity: 50,
    minSize: 4,
    maxSize: 5,
    challenges: [],
  },
  participants: [],
  teams: [],
  overrides: {},
  attendance: null,
  integrations: {},
  demo: false,
});

/** The fictional Stockholm AI — Hack4Good event. Teams are computed, not stored. */
export const demoEvent = (): EventData => ({
  ...emptyEvent(),
  config: DEMO_CONFIG,
  participants: DEMO_PARTICIPANTS,
  demo: true,
});
