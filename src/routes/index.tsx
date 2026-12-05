import { createFileRoute } from "@tanstack/react-router";
import { useMemo, useState, type ReactNode } from "react";
import { Download, Plus, Sparkles, Trash2, Upload, Users } from "lucide-react";
import {
  CSV_TEMPLATE,
  ROLES,
  classifyRoles,
  formTeams,
  parseParticipantsCsv,
  selectParticipants,
  type EventConfig,
  type Participant,
} from "@/lib/matching";
import { DEFAULT_CONFIG, SAMPLE_PARTICIPANTS } from "@/lib/sample-data";
import { TeamCard } from "@/components/teammatch/TeamCard";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "TeamMatch AI — Hackathon team matching" },
      { name: "description", content: "Select participants, manage the waitlist and form balanced hackathon teams automatically." },
      { property: "og:title", content: "TeamMatch AI — Hackathon team matching" },
      { property: "og:description", content: "Select participants, manage the waitlist and form balanced hackathon teams automatically." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Index,
});

type Tab = "setup" | "participants" | "teams";

function Index() {
  const [tab, setTab] = useState<Tab>("setup");
  const [config, setConfig] = useState<EventConfig>(DEFAULT_CONFIG);
  const [participants, setParticipants] = useState<Participant[]>(SAMPLE_PARTICIPANTS);
  const [overrides, setOverrides] = useState<Record<string, "accept" | "waitlist">>({});
  const [uploadMsg, setUploadMsg] = useState<string | null>(null);

  const selection = useMemo(() => selectParticipants(participants, config.capacity, overrides), [participants, config.capacity, overrides]);
  const match = useMemo(() => formTeams(selection.accepted, config), [selection.accepted, config]);

  const roleCounts = useMemo(() => {
    const m = new Map<string, number>();
    for (const p of selection.accepted) for (const r of classifyRoles(p)) m.set(r, (m.get(r) ?? 0) + 1);
    return ROLES.map((r) => ({ role: r, count: m.get(r) ?? 0 }));
  }, [selection.accepted]);
  const maxRole = Math.max(1, ...roleCounts.map((r) => r.count));

  async function onUpload(file: File) {
    if (!/\.csv$/i.test(file.name)) {
      setUploadMsg("Please upload a .csv file. In Excel, use File → Save As → CSV.");
      return;
    }
    const { participants: ps, errors } = parseParticipantsCsv(await file.text());
    if (!ps.length) {
      setUploadMsg(errors[0] ?? "No participants found.");
      return;
    }
    setParticipants(ps);
    setOverrides({});
    setUploadMsg(`Loaded ${ps.length} participants${errors.length ? `, ${errors.length} row(s) skipped` : ""}.`);
  }

  function downloadTemplate() {
    const url = URL.createObjectURL(new Blob([CSV_TEMPLATE], { type: "text/csv" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = "teammatch-template.csv";
    a.click();
    URL.revokeObjectURL(url);
  }

  const num = (k: "capacity" | "minSize" | "maxSize") => (v: string) =>
    setConfig((c) => ({ ...c, [k]: Math.max(1, Number.parseInt(v, 10) || 1) }));

  return (
    <div className="min-h-screen">
      <header className="border-b border-border bg-card/70 backdrop-blur">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-4 px-6 py-4">
          <div className="flex items-center gap-2">
            <div className="grid h-9 w-9 place-items-center rounded-xl bg-primary text-primary-foreground">
              <Sparkles className="h-5 w-5" />
            </div>
            <div>
              <div className="font-display text-lg font-bold leading-none">TeamMatch AI</div>
              <div className="text-xs text-muted-foreground">for Stockholm AI</div>
            </div>
          </div>
          <nav className="ml-auto flex gap-1 rounded-xl bg-muted p-1" role="tablist">
            {(
              [
                ["setup", "Event setup"],
                ["participants", "Participants"],
                ["teams", "Teams"],
              ] as const
            ).map(([k, label]) => (
              <button
                key={k}
                role="tab"
                aria-selected={tab === k}
                onClick={() => setTab(k)}
                className={`rounded-lg px-4 py-1.5 text-sm font-medium transition-colors ${tab === k ? "bg-card text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground"}`}
              >
                {label}
              </button>
            ))}
          </nav>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-6 py-8">
        <section className="mb-8">
          <h1 className="text-3xl font-bold md:text-4xl">{config.eventName}</h1>
          <p className="text-muted-foreground">{config.date} · teams of {config.minSize}–{config.maxSize}</p>
          <div className="mt-5 grid grid-cols-2 gap-3 md:grid-cols-5">
            <Stat label="Registered" value={participants.length} />
            <Stat label="Accepted" value={selection.accepted.length} />
            <Stat label="Seats left" value={Math.max(0, config.capacity - selection.accepted.length)} />
            <Stat label="Waitlisted" value={selection.waitlist.length} />
            <Stat label="Teams" value={match.teams.length} highlight />
          </div>
          {match.warnings.length > 0 && (
            <div className="mt-4 rounded-xl border border-warning/50 bg-warning/10 p-3 text-sm">
              {match.warnings.map((w) => (
                <div key={w}>⚠ {w}</div>
              ))}
            </div>
          )}
        </section>

        {tab === "setup" && (
          <div className="grid gap-6 lg:grid-cols-[1.2fr_1fr]">
            <Panel title="Event details">
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="Event name">
                  <input className={inputCls} value={config.eventName} onChange={(e) => setConfig({ ...config, eventName: e.target.value })} />
                </Field>
                <Field label="Date">
                  <input type="date" className={inputCls} value={config.date} onChange={(e) => setConfig({ ...config, date: e.target.value })} />
                </Field>
                <Field label="Venue capacity">
                  <input type="number" className={inputCls} value={config.capacity} onChange={(e) => num("capacity")(e.target.value)} />
                </Field>
                <div className="grid grid-cols-2 gap-3">
                  <Field label="Min team size">
                    <input type="number" className={inputCls} value={config.minSize} onChange={(e) => num("minSize")(e.target.value)} />
                  </Field>
                  <Field label="Max team size">
                    <input type="number" className={inputCls} value={config.maxSize} onChange={(e) => num("maxSize")(e.target.value)} />
                  </Field>
                </div>
              </div>
              <h3 className="mt-6 mb-2 font-semibold">Challenges</h3>
              <div className="space-y-2">
                {config.challenges.map((c, i) => (
                  <div key={i} className="grid grid-cols-[minmax(0,1fr)_6rem_auto] items-center gap-2">
                    <input
                      aria-label="Challenge name"
                      className={inputCls}
                      value={c.name}
                      onChange={(e) => setConfig({ ...config, challenges: config.challenges.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)) })}
                    />
                    <input
                      aria-label="Max teams"
                      type="number"
                      className={inputCls}
                      value={c.maxTeams}
                      onChange={(e) =>
                        setConfig({ ...config, challenges: config.challenges.map((x, j) => (j === i ? { ...x, maxTeams: Math.max(0, Number.parseInt(e.target.value, 10) || 0) } : x)) })
                      }
                    />
                    <button
                      aria-label="Remove challenge"
                      className="rounded-lg p-2 text-muted-foreground hover:bg-muted hover:text-destructive"
                      onClick={() => setConfig({ ...config, challenges: config.challenges.filter((_, j) => j !== i) })}
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                ))}
                <p className="text-xs text-muted-foreground">Second box: maximum number of teams for that challenge.</p>
                <button
                  className="inline-flex items-center gap-1 text-sm font-medium text-primary"
                  onClick={() => setConfig({ ...config, challenges: [...config.challenges, { name: "New challenge", maxTeams: 2 }] })}
                >
                  <Plus className="h-4 w-4" /> Add challenge
                </button>
              </div>
            </Panel>

            <Panel title="Skill mix of accepted participants">
              <ul className="space-y-2">
                {roleCounts.map((r) => (
                  <li key={r.role} className="grid grid-cols-[9rem_minmax(0,1fr)_2rem] items-center gap-3 text-sm">
                    <span className="truncate text-muted-foreground">{r.role}</span>
                    <div className="h-2 rounded-full bg-muted">
                      <div className="h-full rounded-full bg-primary" style={{ width: `${(r.count / maxRole) * 100}%` }} />
                    </div>
                    <span className="text-right font-medium">{r.count}</span>
                  </li>
                ))}
              </ul>
              <p className="mt-4 text-xs text-muted-foreground">People with several skills count in each matching role.</p>
              <button onClick={() => setTab("teams")} className={`${btnPrimary} mt-6 w-full`}>
                <Users className="h-4 w-4" /> See generated teams
              </button>
            </Panel>
          </div>
        )}

        {tab === "participants" && (
          <Panel
            title="Participants"
            action={
              <div className="flex flex-wrap gap-2">
                <button onClick={downloadTemplate} className={btnGhost}>
                  <Download className="h-4 w-4" /> CSV template
                </button>
                <label className={`${btnPrimary} cursor-pointer`}>
                  <Upload className="h-4 w-4" /> Upload CSV
                  <input type="file" accept=".csv" className="sr-only" onChange={(e) => e.target.files?.[0] && onUpload(e.target.files[0])} />
                </label>
              </div>
            }
          >
            {uploadMsg && <p className="mb-3 rounded-lg bg-accent px-3 py-2 text-sm text-accent-foreground">{uploadMsg}</p>}
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="text-xs uppercase tracking-wide text-muted-foreground">
                  <tr className="border-b border-border">
                    <th className="py-2 pr-3">#</th>
                    <th className="py-2 pr-3">Name</th>
                    <th className="py-2 pr-3">Roles</th>
                    <th className="py-2 pr-3">Level</th>
                    <th className="py-2 pr-3">Status</th>
                    <th className="py-2">Override</th>
                  </tr>
                </thead>
                <tbody>
                  {participants.map((p) => {
                    const accepted = selection.accepted.some((a) => a.id === p.id);
                    return (
                      <tr key={p.id} className="border-b border-border/60 align-top">
                        <td className="py-2 pr-3 text-muted-foreground">{p.order}</td>
                        <td className="py-2 pr-3">
                          <div className="font-medium">{p.name}</div>
                          <div className="text-xs text-muted-foreground">{p.background}</div>
                        </td>
                        <td className="py-2 pr-3 text-xs">{classifyRoles(p).join(", ")}</td>
                        <td className="py-2 pr-3 capitalize">{p.experience}</td>
                        <td className="py-2 pr-3">
                          <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${accepted ? "bg-highlight text-highlight-foreground" : "bg-muted text-muted-foreground"}`}>
                            {accepted ? "Accepted" : "Waitlist"}
                          </span>
                          <div className="mt-1 max-w-56 text-xs text-muted-foreground">{selection.reasons[p.id]}</div>
                        </td>
                        <td className="py-2">
                          <select
                            aria-label={`Override for ${p.name}`}
                            className={`${inputCls} py-1`}
                            value={overrides[p.id] ?? "auto"}
                            onChange={(e) => {
                              const v = e.target.value;
                              setOverrides((o) => {
                                const next = { ...o };
                                if (v === "accept" || v === "waitlist") next[p.id] = v;
                                else delete next[p.id];
                                return next;
                              });
                            }}
                          >
                            <option value="auto">Automatic</option>
                            <option value="accept">Always accept</option>
                            <option value="waitlist">Waitlist</option>
                          </select>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </Panel>
        )}

        {tab === "teams" && (
          <div>
            <div className="grid gap-5 md:grid-cols-2 lg:grid-cols-3">
              {match.teams.map((t) => (
                <TeamCard key={t.id} team={t} />
              ))}
            </div>
            {match.unassigned.length > 0 && (
              <Panel title="Not placed in a team" className="mt-6">
                <ul className="text-sm">
                  {match.unassigned.map((u) => (
                    <li key={u.participant.id}>
                      <span className="font-medium">{u.participant.name}</span> — {u.reason}
                    </li>
                  ))}
                </ul>
              </Panel>
            )}
          </div>
        )}
      </main>
    </div>
  );
}

const inputCls = "w-full rounded-lg border border-input bg-card px-3 py-2 text-sm outline-hidden focus:ring-2 focus:ring-ring/40";
const btnPrimary = "inline-flex items-center justify-center gap-2 rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:bg-primary/90";
const btnGhost = "inline-flex items-center justify-center gap-2 rounded-lg border border-border bg-card px-4 py-2 text-sm font-medium hover:bg-muted";

function Stat({ label, value, highlight }: { label: string; value: number; highlight?: boolean }) {
  return (
    <div className={`rounded-2xl p-4 ${highlight ? "bg-primary text-primary-foreground" : "border border-border bg-card"}`}>
      <div className="font-display text-3xl font-bold">{value}</div>
      <div className={`text-xs ${highlight ? "text-primary-foreground/80" : "text-muted-foreground"}`}>{label}</div>
    </div>
  );
}

function Panel({ title, action, children, className = "" }: { title: string; action?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={`rounded-2xl border border-border bg-card p-6 shadow-sm ${className}`}>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-xl font-semibold">{title}</h2>
        {action}
      </div>
      {children}
    </section>
  );
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="block text-sm">
      <span className="mb-1 block font-medium">{label}</span>
      {children}
    </label>
  );
}
