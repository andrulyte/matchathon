import { useEffect, useMemo, useRef, useState } from "react";
import { Maximize2, Minimize2, RotateCcw } from "lucide-react";
import type { Attendance } from "@/lib/attendance";
import type { Team } from "@/lib/matching";
import type { SkillNetwork as Net } from "@/lib/network";
import { UNASSIGNED, colorAt } from "./palette";

export type NetworkMode = "communities" | "teams" | "attendance";

interface Props {
  network: Net;
  mode: NetworkMode;
  teams: Team[];
  /** Team id -> colour index, so a team keeps its colour across views. */
  teamColor: Map<string, number>;
  attendance: Attendance | null;
  threshold: number;
  search?: string;
  selectedId?: string | null;
  onSelect?: (id: string | null) => void;
  /** Fade people who are not checked in (always on in attendance mode). */
  fadeAbsent?: boolean;
  /** Ring these people, e.g. those who changed team. */
  ringIds?: Set<string>;
  compact?: boolean;
}

export function SkillNetwork({
  network,
  mode,
  teams,
  teamColor,
  attendance,
  threshold,
  search = "",
  selectedId = null,
  onSelect,
  fadeAbsent = false,
  ringIds,
  compact = false,
}: Props) {
  const { width, height } = network;
  const svgRef = useRef<SVGSVGElement>(null);
  const boxRef = useRef<HTMLDivElement>(null);
  const [view, setView] = useState({ k: 1, x: 0, y: 0 });
  const [dragPos, setDragPos] = useState<Record<string, { x: number; y: number }>>({});
  const [hover, setHover] = useState<string | null>(null);
  const [legendFocus, setLegendFocus] = useState<number | string | null>(null);
  const [full, setFull] = useState(false);
  const drag = useRef<{
    kind: "pan" | "node";
    id?: string;
    sx: number;
    sy: number;
    vx: number;
    vy: number;
  } | null>(null);

  // Layout changes (new data) reset manual node positions.
  useEffect(() => setDragPos({}), [network]);
  useEffect(() => setLegendFocus(null), [mode]);
  useEffect(() => {
    const onFs = () => setFull(document.fullscreenElement === boxRef.current);
    document.addEventListener("fullscreenchange", onFs);
    return () => document.removeEventListener("fullscreenchange", onFs);
  }, []);

  const teamOf = useMemo(() => {
    const m = new Map<string, Team>();
    for (const t of teams) for (const mem of t.members) m.set(mem.participant.id, t);
    return m;
  }, [teams]);

  const pos = (i: number) => {
    const n = network.nodes[i]!;
    return dragPos[n.id] ?? n;
  };

  // Wheel zoom needs a non-passive listener to stop the page from scrolling.
  useEffect(() => {
    const svg = svgRef.current;
    if (!svg) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const r = svg.getBoundingClientRect();
      const px = ((e.clientX - r.left) / r.width) * width;
      const py = ((e.clientY - r.top) / r.height) * height;
      setView((v) => {
        const k = Math.min(6, Math.max(0.5, v.k * Math.exp(-e.deltaY * 0.0015)));
        return { k, x: px - ((px - v.x) * k) / v.k, y: py - ((py - v.y) * k) / v.k };
      });
    };
    svg.addEventListener("wheel", onWheel, { passive: false });
    return () => svg.removeEventListener("wheel", onWheel);
  }, [width, height]);

  const toSvg = (e: React.PointerEvent) => {
    const r = svgRef.current!.getBoundingClientRect();
    return {
      x: ((e.clientX - r.left) / r.width) * width,
      y: ((e.clientY - r.top) / r.height) * height,
    };
  };

  const status = (id: string) => attendance?.[id]?.status ?? (attendance ? "absent" : "checked_in");
  const faded = (id: string) =>
    (mode === "attendance" || fadeAbsent) && attendance !== null && status(id) !== "checked_in";

  const colorOf = (i: number) => {
    const n = network.nodes[i]!;
    if (mode === "teams") {
      const t = teamOf.get(n.id);
      return t ? colorAt(teamColor.get(t.id) ?? 0) : UNASSIGNED;
    }
    return colorAt(n.community);
  };
  const groupOf = (i: number): number | string => {
    const n = network.nodes[i]!;
    return mode === "teams" ? (teamOf.get(n.id)?.id ?? "none") : n.community;
  };

  const q = search.trim().toLowerCase();
  const matches = (i: number) => {
    const n = network.nodes[i]!;
    if (
      q &&
      !`${n.participant.name} ${n.roles.join(" ")} ${n.participant.primarySkills.join(" ")}`
        .toLowerCase()
        .includes(q)
    )
      return false;
    if (legendFocus !== null && groupOf(i) !== legendFocus) return false;
    return true;
  };
  const filtering = q !== "" || legendFocus !== null;

  const edges = network.edges.filter((e) => e.weight >= threshold);
  const radius = (i: number) =>
    (compact ? 3 : 4) + Math.min(9, Math.sqrt(network.nodes[i]!.strength) * 2.2);

  const legend =
    mode === "teams"
      ? [
          ...teams.map((t) => ({
            key: t.id as number | string,
            color: colorAt(teamColor.get(t.id) ?? 0),
            label: t.name,
            n: t.members.length,
          })),
          ...(network.nodes.some((n) => !teamOf.has(n.id))
            ? [
                {
                  key: "none" as number | string,
                  color: UNASSIGNED,
                  label: "Not in a team",
                  n: network.nodes.filter((n) => !teamOf.has(n.id)).length,
                },
              ]
            : []),
        ]
      : network.communities.map((c) => ({
          key: c.id as number | string,
          color: colorAt(c.id),
          label: c.label,
          n: c.size,
        }));

  const hovered = hover ? network.nodes.findIndex((n) => n.id === hover) : -1;

  return (
    <div
      ref={boxRef}
      className={`relative rounded-xl border border-border bg-card ${full ? "flex h-full flex-col p-4" : ""}`}
    >
      <svg
        ref={svgRef}
        viewBox={`0 0 ${width} ${height}`}
        className={`block w-full touch-none select-none ${full ? "min-h-0 flex-1" : ""} ${drag.current?.kind === "pan" ? "cursor-grabbing" : "cursor-grab"}`}
        role="img"
        aria-label="Skill-similarity network of participants"
        onPointerDown={(e) => {
          const p = toSvg(e);
          drag.current = { kind: "pan", sx: p.x, sy: p.y, vx: view.x, vy: view.y };
          svgRef.current?.setPointerCapture?.(e.pointerId);
        }}
        onPointerMove={(e) => {
          const d = drag.current;
          if (!d) return;
          const p = toSvg(e);
          if (d.kind === "pan")
            setView((v) => ({ ...v, x: d.vx + p.x - d.sx, y: d.vy + p.y - d.sy }));
          else if (d.id)
            setDragPos((m) => ({
              ...m,
              [d.id!]: { x: (p.x - view.x) / view.k, y: (p.y - view.y) / view.k },
            }));
        }}
        onPointerUp={(e) => {
          const d = drag.current;
          drag.current = null;
          const p = toSvg(e);
          if (d && Math.hypot(p.x - d.sx, p.y - d.sy) < 4)
            onSelect?.(d.kind === "node" ? (d.id ?? null) : null);
        }}
      >
        <g transform={`translate(${view.x},${view.y}) scale(${view.k})`}>
          <g>
            {edges.map((e) => {
              const a = pos(e.source);
              const b = pos(e.target);
              const ida = network.nodes[e.source]!.id;
              const idb = network.nodes[e.target]!.id;
              const dim =
                faded(ida) ||
                faded(idb) ||
                (filtering && !(matches(e.source) && matches(e.target)));
              const sameGroup = groupOf(e.source) === groupOf(e.target);
              return (
                <line
                  key={`${e.source}-${e.target}`}
                  x1={a.x}
                  y1={a.y}
                  x2={b.x}
                  y2={b.y}
                  stroke={sameGroup ? colorOf(e.source) : "#8a94a6"}
                  strokeOpacity={dim ? 0.03 : 0.08 + e.weight * 0.45}
                  strokeWidth={(0.4 + e.weight * 2.2) / Math.sqrt(view.k)}
                />
              );
            })}
          </g>
          <g>
            {network.nodes.map((n, i) => {
              const p = pos(i);
              const st = status(n.id);
              const fade = faded(n.id);
              const dim = filtering && !matches(i);
              const sel = n.id === selectedId;
              const showLabel =
                !compact && (view.k > 1.8 || sel || n.id === hover || (q !== "" && matches(i)));
              return (
                <g
                  key={n.id}
                  transform={`translate(${p.x},${p.y})`}
                  className="cursor-pointer"
                  opacity={fade ? 0.15 : dim ? 0.2 : 1}
                  onPointerEnter={() => setHover(n.id)}
                  onPointerLeave={() => setHover((h) => (h === n.id ? null : h))}
                  onPointerDown={(e) => {
                    e.stopPropagation();
                    const s = toSvg(e);
                    drag.current = {
                      kind: "node",
                      id: n.id,
                      sx: s.x,
                      sy: s.y,
                      vx: view.x,
                      vy: view.y,
                    };
                    svgRef.current?.setPointerCapture?.(e.pointerId);
                  }}
                >
                  {ringIds?.has(n.id) && (
                    <circle
                      r={radius(i) + 4}
                      fill="none"
                      stroke="currentColor"
                      strokeWidth={1.5}
                      className="text-foreground"
                    />
                  )}
                  <circle
                    r={radius(i)}
                    fill={colorOf(i)}
                    stroke={
                      sel
                        ? "currentColor"
                        : st === "cancelled" && (mode === "attendance" || fadeAbsent)
                          ? colorOf(i)
                          : "white"
                    }
                    strokeWidth={sel ? 2.5 : st === "cancelled" ? 1.5 : 1}
                    strokeDasharray={
                      st === "cancelled" && (mode === "attendance" || fadeAbsent)
                        ? "2 2"
                        : undefined
                    }
                    className={sel ? "text-foreground" : ""}
                    fillOpacity={
                      st === "cancelled" && (mode === "attendance" || fadeAbsent) ? 0.2 : 1
                    }
                  />
                  {showLabel && (
                    <text
                      y={-radius(i) - 3}
                      textAnchor="middle"
                      fontSize={11 / view.k}
                      className="fill-foreground"
                      style={{ paintOrder: "stroke" }}
                      stroke="var(--card)"
                      strokeWidth={3 / view.k}
                    >
                      {n.participant.name}
                    </text>
                  )}
                </g>
              );
            })}
          </g>
        </g>
      </svg>

      {hovered >= 0 && !compact && (
        <div className="pointer-events-none absolute top-3 left-3 max-w-64 rounded-lg border border-border bg-popover px-3 py-2 text-xs shadow-md">
          <div className="font-semibold">{network.nodes[hovered]!.participant.name}</div>
          <div className="text-muted-foreground">{network.nodes[hovered]!.roles.join(" · ")}</div>
          {teamOf.get(network.nodes[hovered]!.id) && (
            <div>{teamOf.get(network.nodes[hovered]!.id)!.name}</div>
          )}
        </div>
      )}

      {!compact && (
        <div className="absolute top-3 right-3 flex gap-1">
          <button
            className="rounded-md border border-border bg-card/90 p-1.5 text-muted-foreground hover:text-foreground"
            aria-label="Reset zoom"
            onClick={() => {
              setView({ k: 1, x: 0, y: 0 });
              setDragPos({});
            }}
          >
            <RotateCcw className="h-4 w-4" />
          </button>
          <button
            className="rounded-md border border-border bg-card/90 p-1.5 text-muted-foreground hover:text-foreground"
            aria-label={full ? "Exit full screen" : "Full screen"}
            onClick={() => (full ? document.exitFullscreen() : boxRef.current?.requestFullscreen())}
          >
            {full ? <Minimize2 className="h-4 w-4" /> : <Maximize2 className="h-4 w-4" />}
          </button>
        </div>
      )}

      {!compact && (
        <div className="flex flex-wrap gap-1.5 border-t border-border p-3">
          {legend.map((l) => (
            <button
              key={String(l.key)}
              onClick={() => setLegendFocus((f) => (f === l.key ? null : l.key))}
              className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs ${legendFocus === l.key ? "border-foreground" : "border-border"} ${legendFocus !== null && legendFocus !== l.key ? "opacity-50" : ""}`}
            >
              <span className="h-2.5 w-2.5 rounded-full" style={{ background: l.color }} />
              {l.label}
              <span className="text-muted-foreground">{l.n}</span>
            </button>
          ))}
          {(mode === "attendance" || fadeAbsent) && attendance && (
            <span className="ml-auto text-xs text-muted-foreground">
              Faded: not checked in · dashed: cancelled
            </span>
          )}
        </div>
      )}
    </div>
  );
}
