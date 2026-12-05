import { REQUIREMENT_PRESETS, type Team } from "@/lib/matching";

/** Rows: teams. Columns: required or preferred skills. Cells: people with that skill. */
export function CoverageMatrix({ teams }: { teams: Team[] }) {
  const used = new Set(teams.flatMap((t) => t.requirements.map((r) => r.label)));
  const cols = [
    ...REQUIREMENT_PRESETS.map((p) => p.label).filter((l) => used.has(l)),
    ...[...used].filter((l) => !REQUIREMENT_PRESETS.some((p) => p.label === l)),
  ];
  if (!cols.length)
    return (
      <p className="text-sm text-muted-foreground">
        No challenge has skill requirements yet. Add them under Event setup.
      </p>
    );
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead>
          <tr className="text-xs text-muted-foreground">
            <th className="py-2 pr-3 text-left font-medium">Team</th>
            {cols.map((c) => (
              <th key={c} className="px-2 py-2 text-center font-medium">
                {c}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {teams.map((t) => (
            <tr key={t.id} className="border-t border-border/60">
              <td className="py-1.5 pr-3">
                <div className="font-medium">{t.name}</div>
                <div className="text-xs text-muted-foreground">{t.challenge}</div>
              </td>
              {cols.map((c) => {
                const r = t.requirements.find((x) => x.label === c);
                const tone = !r
                  ? "text-muted-foreground"
                  : r.met
                    ? "bg-success/15 text-foreground"
                    : r.mandatory
                      ? "bg-destructive/15 font-semibold text-destructive"
                      : "bg-warning/20 text-foreground";
                return (
                  <td key={c} className="px-1 py-1 text-center">
                    <span
                      title={
                        r
                          ? `${r.mandatory ? "Mandatory" : "Preferred"}: at least ${r.min}`
                          : "Not required for this challenge"
                      }
                      className={`inline-block min-w-10 rounded-md px-2 py-1 ${tone}`}
                    >
                      {r ? r.count : "–"}
                    </span>
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
      <p className="mt-2 text-xs text-muted-foreground">
        Green: enough. Amber: missing preferred skill. Red: missing mandatory skill. –: not required
        for that challenge.
      </p>
    </div>
  );
}
