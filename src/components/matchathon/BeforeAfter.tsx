import type { PlanStats, ReoptimiseResult, Team } from "@/lib/matching";
import { colorAt } from "./palette";

function Row({
  label,
  before,
  after,
  better,
}: {
  label: string;
  before: string | number;
  after: string | number;
  better?: boolean | null;
}) {
  return (
    <tr className="border-t border-border/60">
      <td className="py-1.5 pr-3 text-muted-foreground">{label}</td>
      <td className="px-3 py-1.5 text-right tabular-nums">{before}</td>
      <td
        className={`px-3 py-1.5 text-right font-semibold tabular-nums ${better === true ? "text-success" : better === false ? "text-destructive" : ""}`}
      >
        {after}
      </td>
    </tr>
  );
}

const cmp = (a: number, b: number, higherIsBetter = true) =>
  a === b ? null : higherIsBetter ? b > a : b < a;

export function BeforeAfterStats({
  before,
  after,
  result,
  restored,
  remaining,
}: {
  before: PlanStats;
  after: PlanStats;
  result: ReoptimiseResult;
  restored: string[];
  remaining: string[];
}) {
  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_1fr]">
      <table className="w-full text-sm">
        <thead>
          <tr className="text-xs text-muted-foreground">
            <th className="text-left font-medium">Checked-in people only</th>
            <th className="px-3 text-right font-medium">Before</th>
            <th className="px-3 text-right font-medium">Proposed</th>
          </tr>
        </thead>
        <tbody>
          <Row label="Teams" before={before.teams} after={after.teams} />
          <Row
            label="Valid teams"
            before={before.viable}
            after={after.viable}
            better={cmp(before.viable, after.viable)}
          />
          <Row
            label="Incomplete teams"
            before={before.incomplete}
            after={after.incomplete}
            better={cmp(before.incomplete, after.incomplete, false)}
          />
          <Row
            label="Mandatory requirements met"
            before={`${before.mandatoryMet}/${before.mandatoryTotal}`}
            after={`${after.mandatoryMet}/${after.mandatoryTotal}`}
            better={cmp(
              before.mandatoryTotal - before.mandatoryMet,
              after.mandatoryTotal - after.mandatoryMet,
              false,
            )}
          />
          <Row
            label="Preferred requirements met"
            before={`${before.preferredMet}/${before.preferredTotal}`}
            after={`${after.preferredMet}/${after.preferredTotal}`}
          />
          <Row
            label="Assigned participants"
            before={before.assigned}
            after={after.assigned}
            better={cmp(before.assigned, after.assigned)}
          />
          <Row label="Unassigned participants" before="–" after={result.unassigned.length} />
          <Row label="Participants moved" before="–" after={result.moved.length} />
        </tbody>
      </table>
      <div className="space-y-3 text-sm">
        {restored.length > 0 && (
          <div>
            <div className="font-semibold text-success">Restored</div>
            <ul className="list-disc pl-5">
              {restored.map((r) => (
                <li key={r}>{r}</li>
              ))}
            </ul>
          </div>
        )}
        {result.dissolved.length > 0 && (
          <div>
            <div className="font-semibold">Merged teams</div>
            <ul className="list-disc pl-5">
              {result.dissolved.map((r) => (
                <li key={r}>{r}</li>
              ))}
            </ul>
          </div>
        )}
        {result.moved.length > 0 && (
          <div>
            <div className="font-semibold">Moves</div>
            <ul className="list-disc pl-5">
              {result.moved.map((m) => (
                <li key={m.participant.id}>
                  {m.participant.name}: {m.from} → {m.to}
                </li>
              ))}
            </ul>
          </div>
        )}
        {remaining.length > 0 && (
          <div>
            <div className="font-semibold text-destructive">Still unmet (mandatory)</div>
            <ul className="list-disc pl-5">
              {remaining.map((r) => (
                <li key={r}>{r}</li>
              ))}
            </ul>
          </div>
        )}
      </div>
    </div>
  );
}

/** Compact side-by-side team lists; people who changed team are marked. */
export function TeamColumns({
  teams,
  teamColor,
  movedIds,
  title,
}: {
  teams: Team[];
  teamColor: Map<string, number>;
  movedIds: Set<string>;
  title: string;
}) {
  return (
    <div>
      <h4 className="mb-2 text-sm font-semibold">{title}</h4>
      <div className="grid gap-2 sm:grid-cols-2">
        {teams.map((t) => (
          <div
            key={t.id}
            className={`rounded-lg border p-2 text-xs ${t.viable ? "border-border" : "border-destructive/50"}`}
          >
            <div className="mb-1 flex items-center gap-1.5 font-semibold">
              <span
                className="h-2 w-2 rounded-full"
                style={{ background: colorAt(teamColor.get(t.id) ?? 0) }}
              />
              {t.name}
              {!t.viable && (
                <span className="ml-auto font-normal text-destructive">incomplete</span>
              )}
            </div>
            <ul>
              {t.members.map((m) => (
                <li
                  key={m.participant.id}
                  className={
                    movedIds.has(m.participant.id)
                      ? "font-semibold text-primary"
                      : "text-muted-foreground"
                  }
                >
                  {m.participant.name}
                  {movedIds.has(m.participant.id) && " ←"}
                </li>
              ))}
              {t.members.length === 0 && (
                <li className="text-muted-foreground italic">no one checked in</li>
              )}
            </ul>
          </div>
        ))}
      </div>
    </div>
  );
}
