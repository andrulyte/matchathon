import type { Attendance } from "@/lib/attendance";
import type { Team } from "@/lib/matching";
import { colorAt } from "./palette";

const EXP_LABEL = { beginner: "Beginner", intermediate: "Mid", expert: "Expert" } as const;

const STATUS = {
  checked_in: { dot: "bg-success", label: "Checked in" },
  cancelled: { dot: "bg-destructive", label: "Cancelled" },
  absent: { dot: "bg-muted-foreground/40", label: "Not checked in" },
} as const;

export function TeamCard({
  team,
  colorIndex,
  attendance,
  movedIds,
}: {
  team: Team;
  colorIndex: number;
  attendance: Attendance | null;
  movedIds?: Set<string>;
}) {
  return (
    <article className="flex flex-col rounded-2xl border border-border bg-card p-5 shadow-sm">
      <header className="flex items-start gap-3">
        <span
          className="mt-1.5 h-3 w-3 shrink-0 rounded-full"
          style={{ background: colorAt(colorIndex) }}
        />
        <div className="min-w-0 flex-1">
          <h3 className="truncate text-lg font-semibold">{team.name}</h3>
          <p className="truncate text-sm text-muted-foreground">{team.challenge}</p>
        </div>
        <span
          className={`shrink-0 rounded-full px-2.5 py-0.5 text-xs font-medium ${team.viable ? "bg-highlight text-highlight-foreground" : "bg-destructive/10 text-destructive"}`}
        >
          {team.viable ? "Valid" : "Needs attention"}
        </span>
      </header>

      {team.requirements.length > 0 && (
        <div className="mt-4 flex flex-wrap gap-1.5">
          {team.requirements.map((r) => (
            <span
              key={r.label}
              title={`${r.mandatory ? "Mandatory" : "Preferred"}: at least ${r.min}. This team has ${r.count}.`}
              className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${
                r.met
                  ? "bg-highlight text-highlight-foreground"
                  : r.mandatory
                    ? "border border-destructive/60 bg-destructive/10 text-destructive"
                    : "border border-dashed border-warning text-foreground"
              }`}
            >
              {r.met ? "✓" : r.mandatory ? "Missing (mandatory):" : "Missing:"} {r.label}{" "}
              {r.met && <span className="opacity-70">×{r.count}</span>}
            </span>
          ))}
        </div>
      )}

      <ul className="mt-4 divide-y divide-border">
        {team.members.map(({ participant: p, roles }) => {
          const st = attendance ? (attendance[p.id]?.status ?? "absent") : null;
          return (
            <li key={p.id} className="grid grid-cols-[minmax(0,1fr)_auto] gap-2 py-2">
              <div className="min-w-0">
                <div className="flex items-center gap-1.5 truncate text-sm font-medium">
                  {st && (
                    <span
                      title={STATUS[st].label}
                      className={`h-2 w-2 shrink-0 rounded-full ${STATUS[st].dot}`}
                    />
                  )}
                  <span className="truncate">{p.name}</span>
                  {movedIds?.has(p.id) && (
                    <span className="rounded bg-accent px-1.5 text-[10px] font-semibold text-accent-foreground">
                      MOVED
                    </span>
                  )}
                </div>
                <div className="truncate text-xs text-muted-foreground">{roles.join(" · ")}</div>
                <div className="truncate text-xs text-muted-foreground/80">
                  {[...p.primarySkills, ...p.secondarySkills].join(", ")}
                </div>
              </div>
              <span className="shrink-0 self-start rounded-md bg-secondary px-2 py-0.5 text-xs text-secondary-foreground">
                {EXP_LABEL[p.experience]}
              </span>
            </li>
          );
        })}
      </ul>

      <div className="mt-auto rounded-xl bg-muted p-3 text-xs text-muted-foreground">
        <div className="mb-1 font-semibold text-foreground">Why this team</div>
        <ul className="list-disc space-y-0.5 pl-4">
          {team.explanation.map((e) => (
            <li key={e}>{e}</li>
          ))}
        </ul>
      </div>
    </article>
  );
}
