import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import {
  AlertTriangle,
  CalendarCheck,
  Check,
  ChevronDown,
  Download,
  FileDown,
  Network,
  Plus,
  RefreshCw,
  RotateCcw,
  Shuffle,
  Trash2,
  Upload,
  Users,
  X,
} from "lucide-react";
import {
  REQUIREMENT_PRESETS,
  ROLES,
  type Attendance,
  type Challenge,
  type EventConfig,
  type EventDayResponse,
  type MatchResult,
  type Participant,
  type PlanResponse,
  type ReoptimiseResponse,
  type SkillShortage,
  type Requirement,
  type Team,
} from "@/lib/types";
import { CSV_TEMPLATE, attendanceToCsv, participantsToCsv, teamsToCsv } from "@/lib/csv-export";
import { DEMO_CONFIG, DEMO_PARTICIPANTS } from "@/lib/demo-data";
import { engineClient, n8nEngineUrl } from "@/lib/n8n";
import { TeamCard } from "@/components/matchathon/TeamCard";
import { CoverageMatrix } from "@/components/matchathon/CoverageMatrix";
import { SkillNetwork, type NetworkMode } from "@/components/matchathon/SkillNetwork";
import { BeforeAfterStats, TeamColumns } from "@/components/matchathon/BeforeAfter";
import { colorAt } from "@/components/matchathon/palette";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "Matchathon — Connecting skills. Building better teams." },
      {
        name: "description",
        content:
          "Select participants, map their skills, form balanced hackathon teams and repair them when people don't show up.",
      },
      { property: "og:title", content: "Matchathon — Connecting skills. Building better teams." },
      {
        property: "og:description",
        content:
          "Select participants, map their skills, form balanced hackathon teams and repair them when people don't show up.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Index,
});

type Tab = "setup" | "participants" | "network" | "teams" | "eventday";

interface Proposal extends ReoptimiseResponse {
  from: Team[];
}

/** Shown until n8n has answered the first time. */
const EMPTY: PlanResponse = {
  roles: {},
  selection: { accepted: [], waitlist: [], reasons: {} },
  plan: { teams: [], unassigned: [], warnings: [], infeasible: [] },
  stats: {
    teams: 0,
    viable: 0,
    incomplete: 0,
    mandatoryMet: 0,
    mandatoryTotal: 0,
    preferredMet: 0,
    preferredTotal: 0,
    assigned: 0,
  },
  configIssues: [],
  network: { nodes: [], edges: [], communities: [], width: 1000, height: 680 },
};

const errorText = (e: unknown) => (e instanceof Error ? e.message : "n8n did not answer.");

function download(filename: string, text: string) {
  const url = URL.createObjectURL(new Blob([text], { type: "text/csv" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

function Index() {
  const [tab, setTab] = useState<Tab>("setup");
  const [config, setConfig] = useState<EventConfig>(DEMO_CONFIG);
  const [participants, setParticipants] = useState<Participant[]>(DEMO_PARTICIPANTS);
  const [overrides, setOverrides] = useState<Record<string, "accept" | "waitlist">>({});
  const [uploadMsg, setUploadMsg] = useState<string | null>(null);
  const [importing, setImporting] = useState(false);
  const [attendance, setAttendance] = useState<Attendance | null>(null);
  const [attendanceMsg, setAttendanceMsg] = useState<string | null>(null);
  const [approved, setApproved] = useState<{ basedOn: MatchResult; teams: Team[] } | null>(null);
  const [proposal, setProposal] = useState<Proposal | null>(null);
  const [mode, setMode] = useState<NetworkMode>("communities");
  const [threshold, setThreshold] = useState(0.25);
  const [search, setSearch] = useState("");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [planRes, setPlanRes] = useState<PlanResponse | null>(null);
  const [dayRes, setDayRes] = useState<EventDayResponse | null>(null);
  const [planning, setPlanning] = useState(false);
  const [working, setWorking] = useState<string | null>(null);
  const [engineError, setEngineError] = useState<string | null>(null);
  const engineUrl = n8nEngineUrl();
  const engine = useMemo(() => (engineUrl ? engineClient(engineUrl) : null), [engineUrl]);

  // Every calculation runs in n8n. Recalculate when the inputs change; typing is debounced.
  const firstPlan = useRef(true);
  useEffect(() => {
    if (!engine) return;
    let live = true;
    setPlanning(true);
    const t = setTimeout(
      () => {
        engine
          .call("plan", { config, participants, overrides })
          .then((r) => {
            if (!live) return;
            setPlanRes(r);
            setEngineError(null);
          })
          .catch((e: unknown) => live && setEngineError(errorText(e)))
          .finally(() => live && setPlanning(false));
      },
      firstPlan.current ? 0 : 500,
    );
    firstPlan.current = false;
    return () => {
      live = false;
      clearTimeout(t);
    };
  }, [engine, config, participants, overrides]);

  const { selection, plan, network, roles } = planRes ?? EMPTY;
  const roleOf = (id: string) => roles[id] ?? [];
  const waitlisted = useMemo(() => selection.waitlist.map((w) => w.participant), [selection]);
  // An accepted reoptimisation only applies to the plan it was based on.
  const teams = approved?.basedOn === plan ? approved.teams : plan.teams;
  const teamColor = useMemo(() => new Map(plan.teams.map((t, i) => [t.id, i])), [plan]);

  // On event day, n8n checks the teams against attendance.
  useEffect(() => {
    setDayRes(null);
    if (!engine || !attendance || !planRes) return;
    let live = true;
    engine
      .call("event-day", { teams, accepted: selection.accepted, attendance, config })
      .then((r) => live && setDayRes(r))
      .catch((e: unknown) => live && setEngineError(errorText(e)));
    return () => {
      live = false;
    };
  }, [engine, teams, selection.accepted, attendance, config, planRes]);

  const presentIds = useMemo(
    () =>
      attendance
        ? new Set(Object.keys(attendance).filter((id) => attendance[id]?.status === "checked_in"))
        : null,
    [attendance],
  );
  const issues = dayRes?.issues ?? [];
  const shortages = dayRes?.shortages ?? [];
  const stats = (attendance ? dayRes?.stats : planRes?.stats) ?? EMPTY.stats;
  const acceptedCheckedIn = presentIds
    ? selection.accepted.filter((p) => presentIds.has(p.id)).length
    : 0;
  const cancelled = attendance
    ? Object.values(attendance).filter((a) => a.status === "cancelled").length
    : 0;

  const roleCounts = useMemo(() => {
    const m = new Map<string, number>();
    for (const p of selection.accepted)
      for (const r of roles[p.id] ?? []) m.set(r, (m.get(r) ?? 0) + 1);
    return ROLES.map((r) => ({ role: r, count: m.get(r) ?? 0 }));
  }, [selection.accepted, roles]);
  const maxRole = Math.max(1, ...roleCounts.map((r) => r.count));

  /** Runs one n8n call with a progress message; errors show in the status bar. */
  async function run<T>(label: string, task: () => Promise<T>): Promise<T | null> {
    setWorking(label);
    try {
      const r = await task();
      setEngineError(null);
      return r;
    } catch (e) {
      setEngineError(errorText(e));
      return null;
    } finally {
      setWorking(null);
    }
  }

  function resetEventDay() {
    setAttendance(null);
    setAttendanceMsg(null);
    setApproved(null);
    setProposal(null);
  }

  function loadDemo() {
    setConfig(DEMO_CONFIG);
    setParticipants(DEMO_PARTICIPANTS);
    setOverrides({});
    setUploadMsg("Loaded the demo event: 60 fictional registrations.");
    resetEventDay();
  }

  async function onUpload(file: File) {
    if (!engine) return;
    if (!/\.csv$/i.test(file.name)) {
      setUploadMsg("Please upload a .csv file. In Excel, use File → Save As → CSV.");
      return;
    }
    const text = await file.text();
    setImporting(true);
    setUploadMsg("Processing in n8n…");
    try {
      const { participants: ps, errors } = await engine.call("participants", {
        csv: text,
        filename: file.name,
      });
      if (!ps.length) {
        setUploadMsg(errors[0] ?? "No participants found.");
        return;
      }
      setParticipants(ps);
      setOverrides({});
      resetEventDay();
      setUploadMsg(
        `Loaded ${ps.length} participants${errors.length ? `, ${errors.length} row(s) skipped` : ""}.`,
      );
    } catch (e) {
      setUploadMsg(errorText(e));
    } finally {
      setImporting(false);
    }
  }

  async function onAttendanceUpload(file: File) {
    if (!engine) return;
    const csv = await file.text();
    const r = await run("Reading attendance in n8n…", () =>
      engine.call("attendance", { csv, participants }),
    );
    if (!r) return;
    if (r.errors.length) {
      setAttendanceMsg(r.errors[0]!);
      return;
    }
    setAttendance(r.attendance);
    setApproved(null);
    setProposal(null);
    const parts = [`Matched ${r.matched} record(s) by participant id or email.`];
    if (r.duplicates.length) parts.push(`${r.duplicates.length} duplicate check-in(s) ignored.`);
    if (r.unmatched.length) parts.push(`${r.unmatched.length} row(s) matched no registration.`);
    setAttendanceMsg(parts.join(" "));
  }

  const simulated = () =>
    engine!.call("simulate", {
      teams: plan.teams,
      accepted: selection.accepted,
      date: config.date,
    });

  async function simulate() {
    if (!engine) return;
    const r = await run("Simulating event day in n8n…", simulated);
    if (!r) return;
    setAttendance(r.attendance);
    setAttendanceMsg(
      "Simulated event day: some accepted participants did not show up, two cancelled.",
    );
    setApproved(null);
    setProposal(null);
  }

  async function downloadSampleAttendance() {
    if (!engine) return;
    const r = await run("Simulating event day in n8n…", simulated);
    if (r)
      download("matchathon-demo-attendance.csv", attendanceToCsv(selection.accepted, r.attendance));
  }

  async function reoptimise() {
    if (!engine || !attendance) return;
    const from = teams;
    const r = await run("Reoptimising in n8n…", () =>
      engine.call("reoptimise", {
        teams: from,
        accepted: selection.accepted,
        waitlist: waitlisted,
        attendance,
        config,
      }),
    );
    if (r) setProposal({ ...r, from });
  }

  const updChallenge = (i: number, patch: Partial<Challenge>) =>
    setConfig((c) => ({
      ...c,
      challenges: c.challenges.map((x, j) => (j === i ? { ...x, ...patch } : x)),
    }));
  const num = (k: "capacity" | "minSize" | "maxSize") => (v: string) =>
    setConfig((c) => ({ ...c, [k]: Math.max(1, Number.parseInt(v, 10) || 1) }));

  const selected = selectedId ? participants.find((p) => p.id === selectedId) : undefined;
  const selectedTeam = selected
    ? teams.find((t) => t.members.some((m) => m.participant.id === selected.id))
    : undefined;

  const tabs: [Tab, string, ReactNode][] = [
    ["setup", "Event setup", null],
    ["participants", "Participants", null],
    ["network", "Skill network", <Network key="n" className="h-3.5 w-3.5" />],
    ["teams", "Teams", null],
    ["eventday", "Event day", <CalendarCheck key="e" className="h-3.5 w-3.5" />],
  ];

  return (
    <div className="min-h-screen">
      <header className="border-b border-border bg-card/70 backdrop-blur">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center gap-4 px-6 py-4">
          <div className="flex items-center gap-2.5">
            <Logo />
            <div>
              <div className="font-display text-lg leading-none font-bold">Matchathon</div>
              <div className="text-xs text-muted-foreground">
                Connecting skills. Building better teams.
              </div>
            </div>
          </div>
          <nav className="ml-auto flex flex-wrap gap-1 rounded-xl bg-muted p-1" role="tablist">
            {tabs.map(([k, label, icon]) => (
              <button
                key={k}
                role="tab"
                aria-selected={tab === k}
                onClick={() => setTab(k)}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-sm font-medium transition-colors ${tab === k ? "bg-card text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground"}`}
              >
                {icon}
                {label}
              </button>
            ))}
          </nav>
        </div>
        <div className="border-t border-border bg-muted/60 text-xs text-muted-foreground">
          <div className="mx-auto max-w-7xl px-6 py-1.5">
            <strong className="text-foreground">Local demo.</strong> Everything runs in this browser
            tab and is lost on reload. Not connected yet: database, login, Luma.{" "}
            <EngineStatus
              url={engineUrl}
              busy={working ?? (planning ? "Calculating in n8n…" : null)}
              error={engineError}
            />
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-7xl px-6 py-8">
        {!engine ? (
          <ConnectN8n />
        ) : (
          <>
            <section className="mb-8">
              <h1 className="text-3xl font-bold md:text-4xl">{config.eventName}</h1>
              <p className="text-muted-foreground">
                {config.date} · venue capacity {config.capacity} · teams of {config.minSize}–
                {config.maxSize}
              </p>
              <div className="mt-5 grid grid-cols-2 gap-3 md:grid-cols-4 lg:grid-cols-7">
                <Stat label="Registered" value={participants.length} />
                <Stat label="Accepted" value={selection.accepted.length} />
                <Stat label="Waitlisted" value={selection.waitlist.length} />
                <Stat label="Checked in" value={attendance ? acceptedCheckedIn : "–"} />
                <Stat label="Cancelled" value={attendance ? cancelled : "–"} />
                <Stat label="Teams" value={stats.teams} />
                <Stat label="Valid teams" value={`${stats.viable}/${stats.teams}`} highlight />
              </div>
              {plan.infeasible.length > 0 && !attendance && <Infeasible items={plan.infeasible} />}
              {plan.warnings.length > 0 && (
                <div className="mt-4 rounded-xl border border-warning/50 bg-warning/10 p-3 text-sm">
                  {plan.warnings.map((w) => (
                    <div key={w}>⚠ {w}</div>
                  ))}
                </div>
              )}
            </section>

            {tab === "setup" && (
              <div className="grid gap-6 lg:grid-cols-[1.4fr_1fr]">
                <Panel title="Event details">
                  <div className="grid gap-4 sm:grid-cols-2">
                    <Field label="Event name">
                      <input
                        className={inputCls}
                        value={config.eventName}
                        onChange={(e) => setConfig({ ...config, eventName: e.target.value })}
                      />
                    </Field>
                    <Field label="Date">
                      <input
                        type="date"
                        className={inputCls}
                        value={config.date}
                        onChange={(e) => setConfig({ ...config, date: e.target.value })}
                      />
                    </Field>
                    <Field label="Venue capacity (participants)">
                      <input
                        type="number"
                        className={inputCls}
                        value={config.capacity}
                        onChange={(e) => num("capacity")(e.target.value)}
                      />
                    </Field>
                    <div className="grid grid-cols-2 gap-3">
                      <Field label="Min team size">
                        <input
                          type="number"
                          className={inputCls}
                          value={config.minSize}
                          onChange={(e) => num("minSize")(e.target.value)}
                        />
                      </Field>
                      <Field label="Max team size">
                        <input
                          type="number"
                          className={inputCls}
                          value={config.maxSize}
                          onChange={(e) => num("maxSize")(e.target.value)}
                        />
                      </Field>
                    </div>
                  </div>

                  <h3 className="mt-6 mb-2 font-semibold">Challenges</h3>
                  <div className="space-y-3">
                    {config.challenges.map((c, i) => (
                      <ChallengeCard
                        key={i}
                        challenge={c}
                        onChange={(patch) => updChallenge(i, patch)}
                        onRemove={() =>
                          setConfig({
                            ...config,
                            challenges: config.challenges.filter((_, j) => j !== i),
                          })
                        }
                      />
                    ))}
                    <button
                      className="inline-flex items-center gap-1 text-sm font-medium text-primary"
                      onClick={() =>
                        setConfig({
                          ...config,
                          challenges: [
                            ...config.challenges,
                            {
                              name: "New challenge",
                              maxTeams: 2,
                              description: "",
                              requirements: [
                                { ...REQUIREMENT_PRESETS[0]!, min: 1, mandatory: true },
                              ],
                            },
                          ],
                        })
                      }
                    >
                      <Plus className="h-4 w-4" /> Add challenge
                    </button>
                  </div>
                </Panel>

                <Panel title="Skill mix of accepted participants">
                  <ul className="space-y-2">
                    {roleCounts.map((r) => (
                      <li
                        key={r.role}
                        className="grid grid-cols-[9rem_minmax(0,1fr)_2rem] items-center gap-3 text-sm"
                      >
                        <span className="truncate text-muted-foreground">{r.role}</span>
                        <div className="h-2 rounded-full bg-muted">
                          <div
                            className="h-full rounded-full bg-primary"
                            style={{ width: `${(r.count / maxRole) * 100}%` }}
                          />
                        </div>
                        <span className="text-right font-medium">{r.count}</span>
                      </li>
                    ))}
                  </ul>
                  <p className="mt-4 text-xs text-muted-foreground">
                    People with several skills count in each matching role. Roles are classified
                    from background and skills with keyword rules.
                  </p>
                  <div className="mt-6 grid gap-2">
                    <button onClick={() => setTab("network")} className={btnPrimary}>
                      <Network className="h-4 w-4" /> Explore the skill network
                    </button>
                    <button onClick={() => setTab("teams")} className={btnGhost}>
                      <Users className="h-4 w-4" /> See generated teams
                    </button>
                  </div>
                </Panel>
              </div>
            )}

            {tab === "participants" && (
              <Panel
                title="Participants"
                action={
                  <div className="flex flex-wrap gap-2">
                    <button onClick={loadDemo} className={btnGhost}>
                      <RotateCcw className="h-4 w-4" /> Load demo event
                    </button>
                    <button
                      onClick={() =>
                        download(
                          "matchathon-demo-registrations.csv",
                          participantsToCsv(DEMO_PARTICIPANTS),
                        )
                      }
                      className={btnGhost}
                    >
                      <Download className="h-4 w-4" /> Sample registrations
                    </button>
                    <button
                      onClick={() => download("matchathon-template.csv", CSV_TEMPLATE)}
                      className={btnGhost}
                    >
                      <Download className="h-4 w-4" /> CSV template
                    </button>
                    <label className={`${btnPrimary} cursor-pointer`}>
                      <Upload className="h-4 w-4" />{" "}
                      {importing ? "Processing…" : "Upload registrations"}
                      <input
                        type="file"
                        accept=".csv"
                        disabled={importing}
                        className="sr-only"
                        onChange={(e) => {
                          const f = e.target.files?.[0];
                          e.target.value = "";
                          if (f) void onUpload(f);
                        }}
                      />
                    </label>
                  </div>
                }
              >
                {uploadMsg && (
                  <p className="mb-3 rounded-lg bg-accent px-3 py-2 text-sm text-accent-foreground">
                    {uploadMsg}
                  </p>
                )}
                <p className="mb-3 text-xs text-muted-foreground">
                  Works with the template above or a Luma guest export. Selection order: organiser
                  overrides, then confirmed attendance, then registration order.
                </p>
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-sm">
                    <thead className="text-xs tracking-wide text-muted-foreground uppercase">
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
                            <td className="py-2 pr-3 text-xs">{roleOf(p.id).join(", ")}</td>
                            <td className="py-2 pr-3 capitalize">{p.experience}</td>
                            <td className="py-2 pr-3">
                              <span
                                className={`rounded-full px-2 py-0.5 text-xs font-medium ${accepted ? "bg-highlight text-highlight-foreground" : "bg-muted text-muted-foreground"}`}
                              >
                                {accepted ? "Accepted" : "Waitlist"}
                              </span>
                              <div className="mt-1 max-w-56 text-xs text-muted-foreground">
                                {selection.reasons[p.id]}
                              </div>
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

            {tab === "network" && (
              <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_20rem]">
                <div className="space-y-3">
                  <div className="flex flex-wrap items-center gap-3">
                    <div className="flex rounded-lg bg-muted p-1 text-sm">
                      {(
                        [
                          ["communities", "Skill communities"],
                          ["teams", "Assigned teams"],
                          ["attendance", "Live attendance"],
                        ] as const
                      ).map(([k, label]) => (
                        <button
                          key={k}
                          onClick={() => setMode(k)}
                          className={`rounded-md px-3 py-1 font-medium ${mode === k ? "bg-card shadow-sm" : "text-muted-foreground"}`}
                        >
                          {label}
                        </button>
                      ))}
                    </div>
                    <label className="flex items-center gap-2 text-sm text-muted-foreground">
                      Min. similarity
                      <input
                        type="range"
                        min={0.1}
                        max={0.8}
                        step={0.05}
                        value={threshold}
                        onChange={(e) => setThreshold(Number(e.target.value))}
                      />
                      <span className="w-8 text-foreground tabular-nums">
                        {threshold.toFixed(2)}
                      </span>
                    </label>
                    <input
                      className={`${inputCls} max-w-56`}
                      placeholder="Search name, role or skill"
                      value={search}
                      onChange={(e) => setSearch(e.target.value)}
                    />
                  </div>
                  <SkillNetwork
                    network={network}
                    mode={mode}
                    teams={teams}
                    teamColor={teamColor}
                    attendance={attendance}
                    threshold={threshold}
                    search={search}
                    selectedId={selectedId}
                    onSelect={setSelectedId}
                  />
                  <p className="text-xs text-muted-foreground">
                    Each dot is a registered participant. Lines join people with similar skills
                    (Jaccard similarity of roles and reported skills); thicker means more similar.
                    Colours are skill communities found with the Louvain method. Teams deliberately
                    mix communities. Scroll to zoom, drag to pan or move people, click for details.
                  </p>
                </div>
                <aside className="space-y-4">
                  {selected ? (
                    <Panel title={selected.name}>
                      <dl className="space-y-2 text-sm">
                        <Info label="Background">{selected.background || "–"}</Info>
                        <Info label="Skills">
                          {[...selected.primarySkills, ...selected.secondarySkills].join(", ") ||
                            "–"}
                        </Info>
                        <Info label="Roles">{roleOf(selected.id).join(", ")}</Info>
                        <Info label="Experience">{selected.experience}</Info>
                        <Info label="Preferred challenges">
                          {selected.projectPreferences.join(", ") || "–"}
                        </Info>
                        <Info label="Team">
                          {selectedTeam ? `${selectedTeam.name} · ${selectedTeam.challenge}` : "–"}
                        </Info>
                        <Info label="Attendance">
                          {!attendance
                            ? "Event day not started"
                            : attendance[selected.id]?.status === "checked_in"
                              ? "Checked in"
                              : attendance[selected.id]?.status === "cancelled"
                                ? "Cancelled"
                                : "Not checked in"}
                        </Info>
                      </dl>
                      <button
                        className={`${btnGhost} mt-4 w-full`}
                        onClick={() => setSelectedId(null)}
                      >
                        Close
                      </button>
                    </Panel>
                  ) : (
                    <Panel title="Skill communities">
                      <ul className="space-y-1.5 text-sm">
                        {network.communities.map((c) => (
                          <li key={c.id} className="flex items-center gap-2">
                            <span
                              className="h-2.5 w-2.5 rounded-full"
                              style={{ background: colorAt(c.id) }}
                            />
                            <span className="flex-1">{c.label}</span>
                            <span className="text-muted-foreground">{c.size}</span>
                          </li>
                        ))}
                      </ul>
                      <p className="mt-3 text-xs text-muted-foreground">
                        Named after each community's most common role. Click a person in the network
                        for details.
                      </p>
                    </Panel>
                  )}
                  {attendance ? (
                    <ShortagePanel shortages={shortages} />
                  ) : (
                    mode === "attendance" && (
                      <Panel title="Live attendance">
                        <p className="text-sm text-muted-foreground">No attendance yet.</p>
                        <button
                          className={`${btnPrimary} mt-3 w-full`}
                          onClick={() => setTab("eventday")}
                        >
                          <CalendarCheck className="h-4 w-4" /> Go to event day
                        </button>
                      </Panel>
                    )
                  )}
                </aside>
              </div>
            )}

            {tab === "teams" && (
              <div className="space-y-6">
                <div className="flex flex-wrap items-center gap-2">
                  <p className="mr-auto text-sm text-muted-foreground">
                    {approved?.basedOn === plan
                      ? "Showing the reoptimised teams you accepted on event day."
                      : "Teams are calculated from the accepted participants and each challenge's requirements."}
                  </p>
                  <button
                    onClick={() => download("matchathon-teams.csv", teamsToCsv(teams))}
                    className={btnGhost}
                  >
                    <FileDown className="h-4 w-4" /> Export teams (CSV)
                  </button>
                </div>
                <div className="grid gap-5 md:grid-cols-2 lg:grid-cols-3">
                  {teams.map((t) => (
                    <TeamCard
                      key={t.id}
                      team={t}
                      colorIndex={teamColor.get(t.id) ?? 0}
                      attendance={attendance}
                    />
                  ))}
                </div>
                <Panel title="Skill coverage matrix">
                  <CoverageMatrix teams={teams} />
                </Panel>
                {plan.unassigned.length > 0 && (
                  <Panel title="Not placed in a team">
                    <ul className="text-sm">
                      {plan.unassigned.map((u) => (
                        <li key={u.participant.id}>
                          <span className="font-medium">{u.participant.name}</span> — {u.reason}
                        </li>
                      ))}
                    </ul>
                  </Panel>
                )}
              </div>
            )}

            {tab === "eventday" && (
              <div className="space-y-6">
                <Panel
                  title="Event day"
                  action={
                    <div className="flex flex-wrap gap-2">
                      <button
                        onClick={() => void simulate()}
                        className={btnPrimary}
                        disabled={!!working}
                      >
                        <Shuffle className="h-4 w-4" /> Simulate event day
                      </button>
                      <label className={`${btnGhost} cursor-pointer`}>
                        <Upload className="h-4 w-4" /> Upload attendance
                        <input
                          type="file"
                          accept=".csv"
                          className="sr-only"
                          onChange={(e) => {
                            const f = e.target.files?.[0];
                            e.target.value = "";
                            if (f) void onAttendanceUpload(f);
                          }}
                        />
                      </label>
                      <button onClick={() => void downloadSampleAttendance()} className={btnGhost}>
                        <Download className="h-4 w-4" /> Sample attendance
                      </button>
                      <button onClick={resetEventDay} className={btnGhost} disabled={!attendance}>
                        <RotateCcw className="h-4 w-4" /> Reset
                      </button>
                    </div>
                  }
                >
                  {attendanceMsg && (
                    <p className="mb-3 rounded-lg bg-accent px-3 py-2 text-sm text-accent-foreground">
                      {attendanceMsg}
                    </p>
                  )}
                  {!attendance ? (
                    <p className="text-sm text-muted-foreground">
                      On the day, upload a check-in export (matched by participant id or email,
                      never by name), or press <strong>Simulate event day</strong> to see what
                      happens when people don't show up.
                    </p>
                  ) : (
                    <div className="grid gap-3 sm:grid-cols-3 lg:grid-cols-6">
                      <Stat label="Expected" value={selection.accepted.length} />
                      <Stat label="Checked in" value={acceptedCheckedIn} />
                      <Stat
                        label="Not checked in"
                        value={selection.accepted.length - acceptedCheckedIn - cancelled}
                      />
                      <Stat label="Cancelled" value={cancelled} />
                      <Stat
                        label="Attendance"
                        value={`${Math.round((acceptedCheckedIn / Math.max(1, selection.accepted.length)) * 100)}%`}
                      />
                      <Stat
                        label="Seats free"
                        value={Math.max(0, config.capacity - acceptedCheckedIn)}
                      />
                    </div>
                  )}
                </Panel>

                {attendance && (
                  <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_22rem]">
                    <div className="space-y-3">
                      <SkillNetwork
                        network={network}
                        mode="attendance"
                        teams={teams}
                        teamColor={teamColor}
                        attendance={attendance}
                        threshold={threshold}
                      />
                    </div>
                    <div className="space-y-4">
                      <Panel
                        title={issues.length ? `${issues.length} problem(s)` : "Teams are fine"}
                      >
                        {issues.length ? (
                          <ul className="space-y-1.5 text-sm">
                            {issues.map((i) => (
                              <li key={i} className="flex gap-2">
                                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-destructive" />
                                {i}
                              </li>
                            ))}
                          </ul>
                        ) : (
                          <p className="text-sm text-muted-foreground">
                            Every team still meets its size and mandatory skills.
                          </p>
                        )}
                        <button
                          className={`${btnPrimary} mt-4 w-full`}
                          onClick={() => void reoptimise()}
                          disabled={!!proposal || !!working}
                        >
                          <RefreshCw className="h-4 w-4" /> Reoptimise teams
                        </button>
                      </Panel>
                      <ShortagePanel shortages={shortages} />
                    </div>
                  </div>
                )}

                {proposal && proposal.from === teams && (
                  <Panel
                    title="Proposed reoptimisation"
                    action={
                      <div className="flex gap-2">
                        <button className={btnGhost} onClick={() => setProposal(null)}>
                          <X className="h-4 w-4" /> Reject
                        </button>
                        <button
                          className={btnPrimary}
                          onClick={() => {
                            setApproved({ basedOn: plan, teams: proposal.result.teams });
                            setProposal(null);
                          }}
                        >
                          <Check className="h-4 w-4" /> Accept new teams
                        </button>
                      </div>
                    }
                  >
                    <p className="mb-4 text-sm text-muted-foreground">
                      Uses checked-in participants only and starts from the current teams. Moving
                      someone has a cost, so people only move when it fixes something. This is a
                      heuristic search: a good plan, not a proven optimum. Nothing changes until you
                      accept.
                    </p>
                    <BeforeAfterStats
                      before={proposal.beforeStats}
                      after={proposal.afterStats}
                      result={proposal.result}
                      restored={proposal.before.flatMap((b) => {
                        const a = proposal.result.teams.find((t) => t.id === b.id);
                        return a
                          ? b.requirements
                              .filter(
                                (r) =>
                                  r.mandatory &&
                                  !r.met &&
                                  a.requirements.find((x) => x.label === r.label)?.met,
                              )
                              .map((r) => `${b.name}: ${r.label.toLowerCase()}`)
                          : [];
                      })}
                      remaining={proposal.remaining}
                    />
                    {proposal.result.infeasible.length > 0 && (
                      <Infeasible items={proposal.result.infeasible} />
                    )}
                    <div className="mt-6 grid gap-6 lg:grid-cols-2">
                      <div className="space-y-3">
                        <SkillNetwork
                          network={network}
                          mode="teams"
                          teams={proposal.before}
                          teamColor={teamColor}
                          attendance={attendance}
                          threshold={threshold}
                          fadeAbsent
                          compact
                        />
                        <TeamColumns
                          title="Before (checked-in people only)"
                          teams={proposal.before}
                          teamColor={teamColor}
                          movedIds={new Set()}
                        />
                      </div>
                      <div className="space-y-3">
                        <SkillNetwork
                          network={network}
                          mode="teams"
                          teams={proposal.result.teams}
                          teamColor={teamColor}
                          attendance={attendance}
                          threshold={threshold}
                          fadeAbsent
                          compact
                          ringIds={new Set(proposal.result.moved.map((m) => m.participant.id))}
                        />
                        <TeamColumns
                          title="Proposed (moved people marked)"
                          teams={proposal.result.teams}
                          teamColor={teamColor}
                          movedIds={new Set(proposal.result.moved.map((m) => m.participant.id))}
                        />
                      </div>
                    </div>
                  </Panel>
                )}

                {attendance && (
                  <div className="grid gap-5 md:grid-cols-2 lg:grid-cols-3">
                    {teams.map((t) => (
                      <TeamCard
                        key={t.id}
                        team={t}
                        colorIndex={teamColor.get(t.id) ?? 0}
                        attendance={attendance}
                      />
                    ))}
                  </div>
                )}
              </div>
            )}
          </>
        )}
      </main>
    </div>
  );
}

function EngineStatus({
  url,
  busy,
  error,
}: {
  url: string | null;
  busy: string | null;
  error: string | null;
}) {
  if (!url) return <span>Engine: n8n is not connected.</span>;
  if (error)
    return (
      <span role="alert" className="font-medium text-destructive">
        Engine error: {error}
      </span>
    );
  return <span>Engine: n8n{busy ? ` · ${busy}` : " (connected)"}.</span>;
}

function ConnectN8n() {
  return (
    <Panel title="Connect the n8n engine">
      <div className="space-y-3 text-sm">
        <p>
          All participant selection, team matching and event-day reoptimisation runs in n8n. Nothing
          is calculated in the browser, so the app needs the Matchathon workflow to work.
        </p>
        <ol className="list-decimal space-y-1.5 pl-5">
          <li>
            In n8n, import <code>n8n/matchathon.workflow.json</code> from this repository and
            activate it.
          </li>
          <li>
            Copy the Production URL of one of its webhooks and remove the operation at the end, for
            example <code>https://you.app.n8n.cloud/webhook/matchathon</code>.
          </li>
          <li>
            Put it in <code>.env.local</code> as <code>VITE_N8N_URL=…</code> and restart{" "}
            <code>npm run dev</code>.
          </li>
        </ol>
        <p className="text-muted-foreground">Details are in n8n/README.md.</p>
      </div>
    </Panel>
  );
}

function ChallengeCard({
  challenge: c,
  onChange,
  onRemove,
}: {
  challenge: Challenge;
  onChange: (patch: Partial<Challenge>) => void;
  onRemove: () => void;
}) {
  const [open, setOpen] = useState(false);
  const reqs = c.requirements ?? [];
  const setReq = (i: number, patch: Partial<Requirement>) =>
    onChange({ requirements: reqs.map((r, j) => (j === i ? { ...r, ...patch } : r)) });
  return (
    <div className="rounded-xl border border-border">
      <div className="grid grid-cols-[auto_minmax(0,1fr)_5.5rem_auto] items-center gap-2 p-2">
        <button
          aria-label={open ? "Collapse challenge" : "Expand challenge"}
          className="rounded-md p-1.5 text-muted-foreground hover:bg-muted"
          onClick={() => setOpen(!open)}
        >
          <ChevronDown className={`h-4 w-4 transition-transform ${open ? "" : "-rotate-90"}`} />
        </button>
        <input
          aria-label="Challenge name"
          className={inputCls}
          value={c.name}
          onChange={(e) => onChange({ name: e.target.value })}
        />
        <input
          aria-label="Max teams"
          title="Maximum number of teams"
          type="number"
          className={inputCls}
          value={c.maxTeams}
          onChange={(e) =>
            onChange({ maxTeams: Math.max(0, Number.parseInt(e.target.value, 10) || 0) })
          }
        />
        <button
          aria-label="Remove challenge"
          className="rounded-lg p-2 text-muted-foreground hover:bg-muted hover:text-destructive"
          onClick={onRemove}
        >
          <Trash2 className="h-4 w-4" />
        </button>
      </div>
      {!open && (
        <div className="flex flex-wrap gap-1 px-3 pb-2 text-xs">
          {reqs.map((r, i) => (
            <span
              key={i}
              className={`rounded-full px-2 py-0.5 ${r.mandatory ? "bg-primary/10 text-primary" : "bg-muted text-muted-foreground"}`}
            >
              {r.mandatory ? "Must" : "Prefer"}: {r.min}× {r.label}
            </span>
          ))}
          <span className="text-muted-foreground">· max {c.maxTeams} teams</span>
        </div>
      )}
      {open && (
        <div className="space-y-3 border-t border-border p-3">
          <Field label="Description">
            <textarea
              className={inputCls}
              rows={2}
              value={c.description ?? ""}
              onChange={(e) => onChange({ description: e.target.value })}
            />
          </Field>
          <div>
            <div className="mb-1 text-sm font-medium">Requirements per team</div>
            <div className="space-y-2">
              {reqs.map((r, i) => (
                <div
                  key={i}
                  className="grid grid-cols-[minmax(0,1fr)_4rem_7.5rem_auto] items-center gap-2"
                >
                  <select
                    aria-label="Skill"
                    className={inputCls}
                    value={r.label}
                    onChange={(e) => {
                      const p = REQUIREMENT_PRESETS.find((x) => x.label === e.target.value);
                      if (p) setReq(i, { label: p.label, anyOf: p.anyOf });
                    }}
                  >
                    {REQUIREMENT_PRESETS.map((p) => (
                      <option key={p.label} value={p.label}>
                        {p.label}
                      </option>
                    ))}
                  </select>
                  <input
                    aria-label="At least"
                    type="number"
                    min={1}
                    className={inputCls}
                    value={r.min}
                    onChange={(e) =>
                      setReq(i, { min: Math.max(1, Number.parseInt(e.target.value, 10) || 1) })
                    }
                  />
                  <select
                    aria-label="Mandatory or preferred"
                    className={inputCls}
                    value={r.mandatory ? "m" : "p"}
                    onChange={(e) => setReq(i, { mandatory: e.target.value === "m" })}
                  >
                    <option value="m">Mandatory</option>
                    <option value="p">Preferred</option>
                  </select>
                  <button
                    aria-label="Remove requirement"
                    className="rounded-lg p-2 text-muted-foreground hover:bg-muted hover:text-destructive"
                    onClick={() => onChange({ requirements: reqs.filter((_, j) => j !== i) })}
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              ))}
            </div>
            <button
              className="mt-2 inline-flex items-center gap-1 text-sm font-medium text-primary"
              onClick={() => {
                const p =
                  REQUIREMENT_PRESETS.find((x) => !reqs.some((r) => r.label === x.label)) ??
                  REQUIREMENT_PRESETS[0]!;
                onChange({
                  requirements: [
                    ...reqs,
                    { label: p.label, anyOf: p.anyOf, min: 1, mandatory: false },
                  ],
                });
              }}
            >
              <Plus className="h-4 w-4" /> Add requirement
            </button>
            <p className="mt-1 text-xs text-muted-foreground">
              Mandatory: a team is not valid without it. Preferred: the optimiser tries to include
              it. One person can count for several requirements.
            </p>
          </div>
        </div>
      )}
    </div>
  );
}

function ShortagePanel({ shortages }: { shortages: SkillShortage[] }) {
  return (
    <Panel title="Skills present today">
      <ul className="space-y-1.5 text-sm">
        {shortages.map((s) => {
          const critical = s.present < s.mandatoryNeed;
          return (
            <li key={s.label} className="grid grid-cols-[minmax(0,1fr)_auto] gap-2">
              <span className={critical ? "font-semibold text-destructive" : ""}>{s.label}</span>
              <span className="text-muted-foreground tabular-nums">
                {s.expected} expected,{" "}
                <span className={critical ? "font-semibold text-destructive" : "text-foreground"}>
                  {s.present} present
                </span>
              </span>
              {critical && (
                <span className="col-span-2 text-xs text-destructive">
                  Mandatory for {s.mandatoryNeed} team(s): not enough people to cover every team.
                </span>
              )}
            </li>
          );
        })}
      </ul>
    </Panel>
  );
}

function Infeasible({ items }: { items: MatchResult["infeasible"] }) {
  return (
    <div className="mt-4 space-y-2 rounded-xl border border-destructive/40 bg-destructive/5 p-3 text-sm">
      {items.map((f) => (
        <div key={f.message}>
          <div className="flex gap-2 font-medium">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-destructive" />
            {f.message}
          </div>
          <ul className="mt-1 list-disc pl-10 text-muted-foreground">
            {f.suggestions.map((s) => (
              <li key={s}>{s}</li>
            ))}
          </ul>
        </div>
      ))}
    </div>
  );
}

function Logo() {
  // Interconnected nodes: complementary skills joined into a team.
  return (
    <svg viewBox="0 0 36 36" className="h-9 w-9" aria-hidden>
      <rect width="36" height="36" rx="10" className="fill-primary" />
      <g stroke="white" strokeOpacity="0.55" strokeWidth="1.4">
        <line x1="10" y1="12" x2="24" y2="10" />
        <line x1="10" y1="12" x2="14" y2="25" />
        <line x1="24" y1="10" x2="26" y2="24" />
        <line x1="14" y1="25" x2="26" y2="24" />
        <line x1="10" y1="12" x2="26" y2="24" />
      </g>
      <circle cx="10" cy="12" r="3.2" fill="#7fb3ff" />
      <circle cx="24" cy="10" r="2.6" fill="#ffb27a" />
      <circle cx="14" cy="25" r="2.6" fill="#7be0b6" />
      <circle cx="26" cy="24" r="3.2" fill="#f49ac1" />
    </svg>
  );
}

const inputCls =
  "w-full rounded-lg border border-input bg-card px-3 py-2 text-sm outline-hidden focus:ring-2 focus:ring-ring/40";
const btnPrimary =
  "inline-flex items-center justify-center gap-2 rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:bg-primary/90 disabled:opacity-50";
const btnGhost =
  "inline-flex items-center justify-center gap-2 rounded-lg border border-border bg-card px-4 py-2 text-sm font-medium hover:bg-muted disabled:opacity-50";

function Stat({
  label,
  value,
  highlight,
}: {
  label: string;
  value: number | string;
  highlight?: boolean;
}) {
  return (
    <div
      className={`rounded-2xl p-4 ${highlight ? "bg-primary text-primary-foreground" : "border border-border bg-card"}`}
    >
      <div className="font-display text-3xl font-bold">{value}</div>
      <div
        className={`text-xs ${highlight ? "text-primary-foreground/80" : "text-muted-foreground"}`}
      >
        {label}
      </div>
    </div>
  );
}

function Info({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div>
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd>{children}</dd>
    </div>
  );
}

function Panel({
  title,
  action,
  children,
  className = "",
}: {
  title: string;
  action?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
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
