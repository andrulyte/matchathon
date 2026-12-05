import { COVERAGE_GROUPS, type Team } from "@/lib/matching";

const EXP_LABEL = { beginner: "Beginner", intermediate: "Mid", expert: "Expert" } as const;

export function TeamCard({ team }: { team: Team }) {
  const scoreTone = team.score >= 80 ? "bg-success" : team.score >= 60 ? "bg-warning" : "bg-destructive";
  return (
    <article className="flex flex-col rounded-2xl border border-border bg-card p-5 shadow-sm">
      <header className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-3">
        <div className="min-w-0">
          <h3 className="truncate text-lg font-semibold">{team.name}</h3>
          <p className="text-sm text-muted-foreground">{team.challenge}</p>
        </div>
        <div className="shrink-0 text-right">
          <div className="font-display text-2xl font-bold">{team.score}</div>
          <div className="text-xs text-muted-foreground">match score</div>
        </div>
      </header>
      <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-muted">
        <div className={`h-full ${scoreTone}`} style={{ width: `${team.score}%` }} />
      </div>

      <div className="mt-4 flex flex-wrap gap-1.5">
        {COVERAGE_GROUPS.map((g) => {
          const ok = team.coverage.includes(g.label);
          return (
            <span
              key={g.key}
              className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${ok ? "bg-highlight text-highlight-foreground" : "border border-dashed border-destructive/50 text-destructive"}`}
            >
              {ok ? "✓" : "Missing:"} {g.label}
            </span>
          );
        })}
      </div>

      <ul className="mt-4 divide-y divide-border">
        {team.members.map(({ participant: p, roles }) => (
          <li key={p.id} className="grid grid-cols-[minmax(0,1fr)_auto] gap-2 py-2">
            <div className="min-w-0">
              <div className="truncate text-sm font-medium">{p.name}</div>
              <div className="truncate text-xs text-muted-foreground">{roles.join(" · ")}</div>
              <div className="truncate text-xs text-muted-foreground/80">{[...p.primarySkills, ...p.secondarySkills].join(", ")}</div>
            </div>
            <span className="shrink-0 self-start rounded-md bg-secondary px-2 py-0.5 text-xs text-secondary-foreground">
              {EXP_LABEL[p.experience]}
            </span>
          </li>
        ))}
      </ul>

      <div className="mt-auto rounded-xl bg-muted p-3 pt-3 text-xs text-muted-foreground">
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
