import { readdirSync } from "node:fs";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";
import {
  classifyRoles,
  formTeams,
  parseParticipantsCsv,
  selectParticipants,
} from "../../n8n/engine/matching";
import * as ops from "../../n8n/engine/operations";
// @ts-expect-error plain JavaScript build script
import { OPERATIONS, readCodeNode, sha, sourceHash, webhookPath } from "../../n8n/build.mjs";
import { DEMO_CONFIG, DEMO_PARTICIPANTS } from "@/lib/demo-data";
import {
  callEngine,
  checkResponse,
  engineClient,
  n8nEngineUrl,
  toParticipantImport,
} from "@/lib/n8n";
import { ENGINE_OPERATIONS, type Team } from "@/lib/types";
import { fakeN8n, loadWorkflow, read, root, runOperation } from "./n8n-workflow";

const csv = read("contracts/fixtures/participants.csv");
const expected = JSON.parse(read("contracts/fixtures/participants.expected.json"));
const json = <T>(v: T): T => JSON.parse(JSON.stringify(v));

describe("n8n workflow file", () => {
  const wf = loadWorkflow();
  const engineNodes = wf.nodes.filter((n) =>
    n.parameters.jsCode?.startsWith("// matchathon-engine:"),
  );

  it("has one webhook → Code node per engine operation", () => {
    expect(Object.keys(OPERATIONS).sort()).toEqual([...ENGINE_OPERATIONS].sort());
    for (const op of ENGINE_OPERATIONS) {
      const hook = wf.nodes.find((n) => n.parameters.path === webhookPath(op));
      expect(hook?.parameters).toMatchObject({ httpMethod: "POST", responseMode: "lastNode" });
    }
    expect(engineNodes).toHaveLength(ENGINE_OPERATIONS.length);
  });

  it("is built from the current engine source (run npm run n8n:build)", () => {
    for (const n of engineNodes)
      expect(readCodeNode(n.parameters.jsCode).source).toBe(sourceHash());
  });

  it("engine code was not edited by hand in n8n", () => {
    for (const n of engineNodes) {
      const { code, body } = readCodeNode(n.parameters.jsCode);
      expect(sha(body), n.name).toBe(code);
    }
  });

  it("the engine is plain TypeScript without app or UI imports", () => {
    const dir = path.join(root, "n8n/engine");
    for (const f of readdirSync(dir)) {
      const src = read(`n8n/engine/${f}`);
      const imports = [...src.matchAll(/from "([^"]+)"/g)].map((m) => m[1]);
      for (const i of imports)
        expect(i, `${f}: ${i}`).toMatch(/^(\.\/|\.\.\/\.\.\/src\/lib\/types$)/);
    }
  });

  it("the app never runs the engine itself", () => {
    const files = (d: string): string[] =>
      readdirSync(path.join(root, d), { withFileTypes: true }).flatMap((e) =>
        e.isDirectory() ? files(`${d}/${e.name}`) : [`${d}/${e.name}`],
      );
    // events.functions.ts re-checks teams on the server before publishing them.
    const app = [...files("src/routes"), ...files("src/components"), ...files("src/lib")].filter(
      (f) => f !== "src/lib/events.functions.ts",
    );
    for (const f of app) expect(read(f), f).not.toMatch(/from\s+["'][^"']*n8n\/engine/);
  });
});

describe("engine operations in n8n", () => {
  it("participants: matches the shared fixture", () => {
    expect(runOperation("participants", { csv, filename: "participants.csv" })).toEqual(expected);
    expect(parseParticipantsCsv(csv)).toEqual(expected);
  });

  it("participants: reads a Luma guest export", () => {
    const luma = read("contracts/fixtures/luma.csv");
    const want = JSON.parse(read("contracts/fixtures/luma.expected.json"));
    expect(runOperation("participants", { csv: luma })).toEqual(want);
    const { participants, errors } = parseParticipantsCsv(luma);
    expect(participants.map((p) => p.name)).toEqual(["Tove Ek", "Rami Saad"]);
    expect(participants.map((p) => p.confirmed)).toEqual([true, true]);
    expect(classifyRoles(participants[1]!)).toContain("Marketing / BizDev");
    // The company column ("Klara AI") must not make someone an AI engineer.
    expect(classifyRoles(participants[0]!)).toEqual(["Software Engineer"]);
    expect(errors).toEqual(["Row 4: Ines Moll is awaiting approval, skipped.", "Row 5: Bo Falk was declined, skipped."]);
  });

  it("participants: reports an empty upload", () => {
    expect(runOperation("participants", {})).toEqual({
      participants: [],
      errors: ["The file is empty."],
    });
  });

  const planReq = { config: DEMO_CONFIG, participants: DEMO_PARTICIPANTS, overrides: {} };

  it("plan: same result in n8n as the engine source", () => {
    const out = runOperation("plan", planReq) as ReturnType<typeof ops.plan>;
    expect(out).toEqual(json(ops.plan(planReq)));
    expect(out.selection.accepted).toHaveLength(50);
    expect(out.plan.teams.length).toBeGreaterThan(0);
    expect(out.network.nodes).toHaveLength(60);
    expect(() => checkResponse("plan", out)).not.toThrow();
  });

  it("event day: simulate, check and reoptimise in n8n", () => {
    const sel = selectParticipants(DEMO_PARTICIPANTS, DEMO_CONFIG.capacity);
    const teams: Team[] = formTeams(sel.accepted, DEMO_CONFIG).teams;
    const base = { teams, accepted: sel.accepted };
    const sim = runOperation("simulate", { ...base, date: DEMO_CONFIG.date }) as {
      attendance: Record<string, unknown>;
    };
    expect(sim).toEqual(json(ops.simulate({ ...base, date: DEMO_CONFIG.date })));
    const day = { ...base, attendance: sim.attendance, config: DEMO_CONFIG };
    const check = runOperation("event-day", day);
    expect(check).toEqual(json(ops.eventDay(day)));
    expect((check as { issues: string[] }).issues.length).toBeGreaterThan(0);
    const reReq = { ...day, waitlist: sel.waitlist.map((w) => w.participant) };
    const re = runOperation("reoptimise", reReq);
    expect(re).toEqual(json(ops.reoptimise(reReq)));
    expect(() => checkResponse("reoptimise", re)).not.toThrow();
  });

  it("attendance: matches by id or email", () => {
    const people = DEMO_PARTICIPANTS.slice(0, 3);
    const out = runOperation("attendance", {
      csv: `participant_id,email,status\n${people[0]!.id},,checked_in\n,${people[1]!.email},cancelled\n`,
      participants: people,
    }) as { matched: number };
    expect(out.matched).toBe(2);
  });

  it("answers { error } for a bad request instead of failing", () => {
    expect(runOperation("plan", {})).toEqual({
      error: "Missing in request: config, participants.",
    });
  });
});

describe("n8n client", () => {
  const base = "https://n8n.test/webhook/matchathon";

  it("reads the base URL from VITE_N8N_URL", () => {
    expect(n8nEngineUrl({})).toBeNull();
    expect(n8nEngineUrl({ VITE_N8N_URL: ` ${base}/ ` })).toBe(base);
  });

  it("posts each operation to <base>/<operation>", async () => {
    const fetchFn = vi.fn(fakeN8n(base));
    const r = await callEngine(base, "participants", { csv, filename: "a.csv" }, fetchFn);
    expect(r).toEqual(expected);
    const [url, init] = fetchFn.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe(`${base}/participants`);
    expect(init.method).toBe("POST");
    expect(JSON.parse(init.body as string)).toEqual({ csv, filename: "a.csv" });
    const plan = await engineClient(base, fetchFn).call("plan", {
      config: DEMO_CONFIG,
      participants: DEMO_PARTICIPANTS,
      overrides: {},
    });
    expect(plan.plan.teams.length).toBeGreaterThan(0);
  });

  it("drops malformed participants", () => {
    expect(toParticipantImport(expected)).toEqual(expected);
    const r = toParticipantImport({
      participants: [{ id: "x" }, null, expected.participants[0]],
      errors: [],
    });
    expect(r.participants).toHaveLength(1);
    expect(r.errors[0]).toMatch(/2 record/);
  });

  it("explains failures", async () => {
    const down = (async () => {
      throw new TypeError("fetch failed");
    }) as unknown as typeof fetch;
    await expect(callEngine(base, "participants", { csv }, down)).rejects.toThrow(/reach n8n/);
    const notFound = (async () =>
      new Response(JSON.stringify({ message: "webhook not registered" }), {
        status: 404,
      })) as unknown as typeof fetch;
    await expect(callEngine(base, "participants", { csv }, notFound)).rejects.toThrow(
      "n8n: webhook not registered",
    );
    const engineError = (async () =>
      new Response(
        JSON.stringify({ error: "Missing in request: config." }),
      )) as unknown as typeof fetch;
    await expect(callEngine(base, "simulate", {} as never, engineError)).rejects.toThrow(
      "n8n: Missing in request: config.",
    );
    const wrongShape = (async () =>
      new Response(JSON.stringify({ teams: 1 }))) as unknown as typeof fetch;
    await expect(callEngine(base, "event-day", {} as never, wrongShape)).rejects.toThrow(
      /unexpected shape \(issues, shortages, stats.teams\)/,
    );
  });
});
