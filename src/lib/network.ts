// Skill-similarity network: who has similar skills, which skill communities
// exist, and a reproducible layout. Plain TypeScript with no React imports.
import { classifyRoles, type Participant, type Role } from "./matching";

export interface NetNode {
  id: string;
  participant: Participant;
  roles: Role[];
  /** Index into communities. */
  community: number;
  /** Sum of similarity weights in the layout graph. */
  strength: number;
  x: number;
  y: number;
}

export interface NetEdge {
  source: number;
  target: number;
  weight: number;
}

export interface Community {
  id: number;
  label: string;
  size: number;
}

export interface SkillNetwork {
  nodes: NetNode[];
  /** Every pair with similarity > 0, strongest first. Filter by weight to display. */
  edges: NetEdge[];
  communities: Community[];
  width: number;
  height: number;
}

const norm = (s: string) =>
  s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9+#]+/g, " ")
    .trim();

/** The skill vector of a person: standardised roles plus their reported skills. */
export function skillSet(p: Participant, roles: Role[] = classifyRoles(p)): Set<string> {
  const s = new Set<string>();
  for (const r of roles) if (r !== "Beginner / Student") s.add(`role:${r}`);
  for (const k of [...p.primarySkills, ...p.secondarySkills]) {
    const n = norm(k);
    if (n) s.add(`skill:${n}`);
  }
  return s;
}

export function jaccard(a: Set<string>, b: Set<string>): number {
  if (!a.size && !b.size) return 0;
  let inter = 0;
  for (const x of a) if (b.has(x)) inter++;
  return inter / (a.size + b.size - inter);
}

/**
 * Louvain community detection (modularity optimisation with aggregation).
 * Deterministic: nodes are visited in index order and ties keep the current community.
 */
export function louvain(n: number, edges: NetEdge[]): number[] {
  let adj: Map<number, number>[] = Array.from({ length: n }, () => new Map());
  let total = 0;
  for (const e of edges) {
    if (e.source === e.target || e.weight <= 0) continue;
    adj[e.source]!.set(e.target, (adj[e.source]!.get(e.target) ?? 0) + e.weight);
    adj[e.target]!.set(e.source, (adj[e.target]!.get(e.source) ?? 0) + e.weight);
    total += e.weight;
  }
  let membership = Array.from({ length: n }, (_, i) => i);
  if (total === 0) return membership;
  const m2 = 2 * total;

  for (let level = 0; level < 20; level++) {
    const N = adj.length;
    const k = adj.map((nb) => [...nb.values()].reduce((s, w) => s + w, 0));
    const comm = Array.from({ length: N }, (_, i) => i);
    const tot = [...k];
    let improved = false;
    for (let pass = 0, moved = true; moved && pass < 50; pass++) {
      moved = false;
      for (let i = 0; i < N; i++) {
        const ci = comm[i]!;
        const w = new Map<number, number>();
        for (const [j, wij] of adj[i]!) if (j !== i) w.set(comm[j]!, (w.get(comm[j]!) ?? 0) + wij);
        tot[ci]! -= k[i]!;
        let best = ci;
        let bestGain = (w.get(ci) ?? 0) - (tot[ci]! * k[i]!) / m2;
        for (const [c, wc] of w) {
          const gain = wc - (tot[c]! * k[i]!) / m2;
          if (gain > bestGain + 1e-12) {
            bestGain = gain;
            best = c;
          }
        }
        tot[best]! += k[i]!;
        if (best !== ci) {
          comm[i] = best;
          moved = true;
          improved = true;
        }
      }
    }
    if (!improved) break;
    const relabel = new Map<number, number>();
    for (const c of comm) if (!relabel.has(c)) relabel.set(c, relabel.size);
    membership = membership.map((c) => relabel.get(comm[c]!)!);
    const next: Map<number, number>[] = Array.from({ length: relabel.size }, () => new Map());
    adj.forEach((nb, i) => {
      const a = relabel.get(comm[i]!)!;
      for (const [j, w] of nb) {
        const b = relabel.get(comm[j]!)!;
        next[a]!.set(b, (next[a]!.get(b) ?? 0) + w);
      }
    });
    adj = next;
  }
  return membership;
}

/**
 * Deterministic force-directed layout (Fruchterman–Reingold). Starts from
 * positions grouped by community, so the same data always gives the same map.
 */
function layout(
  n: number,
  edges: NetEdge[],
  groups: number[],
  width: number,
  height: number,
): { x: number; y: number }[] {
  const nGroups = Math.max(1, ...groups.map((g) => g + 1));
  const pos = Array.from({ length: n }, (_, i) => {
    const ga = (2 * Math.PI * groups[i]!) / nGroups;
    const r = 6 * Math.sqrt(i + 1);
    const a = i * 2.399963; // golden angle spiral inside each group
    return { x: Math.cos(ga) * 120 + Math.cos(a) * r, y: Math.sin(ga) * 120 + Math.sin(a) * r };
  });
  const area = width * height;
  const kk = Math.sqrt(area / Math.max(1, n)) * 0.55;
  let temp = width / 8;
  const iterations = 300;
  for (let it = 0; it < iterations; it++) {
    const disp = pos.map(() => ({ x: 0, y: 0 }));
    for (let i = 0; i < n; i++)
      for (let j = i + 1; j < n; j++) {
        const dx = pos[i]!.x - pos[j]!.x;
        const dy = pos[i]!.y - pos[j]!.y;
        const d = Math.max(0.01, Math.hypot(dx, dy));
        const f = (kk * kk) / d;
        disp[i]!.x += (dx / d) * f;
        disp[i]!.y += (dy / d) * f;
        disp[j]!.x -= (dx / d) * f;
        disp[j]!.y -= (dy / d) * f;
      }
    for (const e of edges) {
      const a = pos[e.source]!;
      const b = pos[e.target]!;
      const dx = a.x - b.x;
      const dy = a.y - b.y;
      const d = Math.max(0.01, Math.hypot(dx, dy));
      const f = ((d * d) / kk) * e.weight * 2;
      disp[e.source]!.x -= (dx / d) * f;
      disp[e.source]!.y -= (dy / d) * f;
      disp[e.target]!.x += (dx / d) * f;
      disp[e.target]!.y += (dy / d) * f;
    }
    for (let i = 0; i < n; i++) {
      const p = pos[i]!;
      disp[i]!.x -= p.x * 0.02 * kk * 0.1; // gravity keeps unconnected nodes in view
      disp[i]!.y -= p.y * 0.02 * kk * 0.1;
      const d = Math.max(0.01, Math.hypot(disp[i]!.x, disp[i]!.y));
      const step = Math.min(d, temp);
      p.x += (disp[i]!.x / d) * step;
      p.y += (disp[i]!.y / d) * step;
    }
    temp *= 0.985;
  }
  // Fit into the canvas with a margin.
  const xs = pos.map((p) => p.x);
  const ys = pos.map((p) => p.y);
  const [minX, maxX, minY, maxY] = [
    Math.min(...xs),
    Math.max(...xs),
    Math.min(...ys),
    Math.max(...ys),
  ];
  const margin = 40;
  const s = Math.min(
    (width - 2 * margin) / Math.max(1, maxX - minX),
    (height - 2 * margin) / Math.max(1, maxY - minY),
  );
  const ox = (width - (maxX - minX) * s) / 2;
  const oy = (height - (maxY - minY) * s) / 2;
  return pos.map((p) => ({ x: ox + (p.x - minX) * s, y: oy + (p.y - minY) * s }));
}

/** Weakest similarity used for communities and layout. Display can filter higher. */
export const LAYOUT_MIN_SIMILARITY = 0.15;

export function buildSkillNetwork(
  participants: Participant[],
  width = 1000,
  height = 680,
): SkillNetwork {
  const roles = participants.map((p) => classifyRoles(p));
  const sets = participants.map((p, i) => skillSet(p, roles[i]));
  const edges: NetEdge[] = [];
  for (let i = 0; i < participants.length; i++)
    for (let j = i + 1; j < participants.length; j++) {
      const w = jaccard(sets[i]!, sets[j]!);
      if (w > 0) edges.push({ source: i, target: j, weight: Math.round(w * 1000) / 1000 });
    }
  edges.sort((a, b) => b.weight - a.weight || a.source - b.source || a.target - b.target);

  const layoutEdges = edges.filter((e) => e.weight >= LAYOUT_MIN_SIMILARITY);
  const raw = louvain(participants.length, layoutEdges);

  // Number communities by size (largest first) and name them by their most common role.
  const sizes = new Map<number, number>();
  for (const c of raw) sizes.set(c, (sizes.get(c) ?? 0) + 1);
  const order = [...sizes.keys()].sort((a, b) => sizes.get(b)! - sizes.get(a)! || a - b);
  const renum = new Map(order.map((c, i) => [c, i]));
  const community = raw.map((c) => renum.get(c)!);
  const communities: Community[] = order.map((_, id) => {
    const members = participants.map((_, i) => i).filter((i) => community[i] === id);
    const counts = new Map<Role, number>();
    for (const i of members)
      for (const r of roles[i]!)
        if (r !== "Beginner / Student") counts.set(r, (counts.get(r) ?? 0) + 1);
    const top = [...counts.entries()].sort((a, b) => b[1] - a[1])[0];
    return { id, label: top ? top[0] : "Unclassified", size: members.length };
  });

  const strength = participants.map(() => 0);
  for (const e of layoutEdges) {
    strength[e.source]! += e.weight;
    strength[e.target]! += e.weight;
  }
  const pos = layout(participants.length, layoutEdges, community, width, height);
  const nodes: NetNode[] = participants.map((p, i) => ({
    id: p.id,
    participant: p,
    roles: roles[i]!,
    community: community[i]!,
    strength: Math.round(strength[i]! * 100) / 100,
    x: Math.round(pos[i]!.x * 10) / 10,
    y: Math.round(pos[i]!.y * 10) / 10,
  }));
  return { nodes, edges, communities, width, height };
}
