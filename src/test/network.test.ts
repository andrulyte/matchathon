import { describe, expect, it } from "vitest";
import { buildSkillNetwork, jaccard, louvain, skillSet } from "../../n8n/engine/network";
import { DEMO_PARTICIPANTS } from "@/lib/demo-data";

describe("skill network", () => {
  const net = buildSkillNetwork(DEMO_PARTICIPANTS);

  it("computes Jaccard similarity of skill sets", () => {
    expect(jaccard(new Set(["a", "b"]), new Set(["b", "c"]))).toBeCloseTo(1 / 3);
    expect(jaccard(new Set(["a"]), new Set(["b"]))).toBe(0);
  });

  it("derives every edge from shared skills, never invented", () => {
    for (const e of net.edges.slice(0, 200)) {
      const a = skillSet(net.nodes[e.source]!.participant);
      const b = skillSet(net.nodes[e.target]!.participant);
      expect(e.weight).toBeCloseTo(jaccard(a, b), 3);
      expect(e.weight).toBeGreaterThan(0);
    }
  });

  it("finds the two obvious communities in two cliques joined by one weak edge", () => {
    const edges = [
      [0, 1],
      [0, 2],
      [1, 2],
      [3, 4],
      [3, 5],
      [4, 5],
    ].map(([source, target]) => ({ source: source!, target: target!, weight: 1 }));
    edges.push({ source: 2, target: 3, weight: 0.1 });
    const c = louvain(6, edges);
    expect(new Set([c[0], c[1], c[2]]).size).toBe(1);
    expect(new Set([c[3], c[4], c[5]]).size).toBe(1);
    expect(c[0]).not.toBe(c[3]);
  });

  it("detects several labelled skill communities in the demo", () => {
    expect(net.communities.length).toBeGreaterThanOrEqual(4);
    expect(net.communities.map((c) => c.label)).toEqual(
      expect.arrayContaining(["Software Engineer", "UX/UI Designer"]),
    );
    expect(net.communities.reduce((s, c) => s + c.size, 0)).toBe(DEMO_PARTICIPANTS.length);
  });

  it("is reproducible and keeps nodes inside the canvas", () => {
    const again = buildSkillNetwork(DEMO_PARTICIPANTS);
    expect(again.nodes.map((n) => [n.x, n.y, n.community])).toEqual(
      net.nodes.map((n) => [n.x, n.y, n.community]),
    );
    for (const n of net.nodes) {
      expect(n.x).toBeGreaterThanOrEqual(0);
      expect(n.x).toBeLessThanOrEqual(net.width);
      expect(n.y).toBeGreaterThanOrEqual(0);
      expect(n.y).toBeLessThanOrEqual(net.height);
    }
  });
});
