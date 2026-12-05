import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";
import { classifyRoles, parseParticipantsCsv } from "@/lib/matching";
import { n8nImportUrl, processCsvWithN8n, toParticipantImport } from "@/lib/n8n";

const root = path.resolve(__dirname, "../..");
const read = (f: string) => readFileSync(path.join(root, f), "utf8");
const csv = read("contracts/fixtures/participants.csv");
const expected = JSON.parse(read("contracts/fixtures/participants.expected.json"));

/** Runs the workflow's Code node the way n8n does, with the webhook item as input. */
function runCodeNode(body: unknown): unknown {
  const wf = JSON.parse(read("n8n/matchathon-import.workflow.json"));
  const node = wf.nodes.find((n: { type: string }) => n.type === "n8n-nodes-base.code");
  const $input = { first: () => ({ json: { body } }), all: () => [{ json: { body } }] };
  const out = new Function("$input", node.parameters.jsCode)($input) as { json: unknown }[];
  return out[0]?.json;
}

describe("shared participant contract", () => {
  it("browser CSV parser matches the shared fixture", () => {
    expect(parseParticipantsCsv(csv)).toEqual(expected);
  });

  it("n8n workflow matches the shared fixture", () => {
    expect(runCodeNode({ csv, filename: "participants.csv" })).toEqual(expected);
  });

  it("both parsers read a Luma guest export the same way", () => {
    const luma = read("contracts/fixtures/luma.csv");
    const want = JSON.parse(read("contracts/fixtures/luma.expected.json"));
    expect(parseParticipantsCsv(luma)).toEqual(want);
    expect(runCodeNode({ csv: luma, filename: "luma.csv" })).toEqual(want);
  });

  it("Luma: uses the skill column, confirmed_attendance, first+last name, and skips declined", () => {
    const { participants, errors } = parseParticipantsCsv(read("contracts/fixtures/luma.csv"));
    expect(participants.map((p) => p.name)).toEqual(["Tove Ek", "Rami Saad", "Ines Moll"]);
    expect(participants.map((p) => p.confirmed)).toEqual([true, true, false]);
    expect(classifyRoles(participants[1]!)).toContain("Marketing / BizDev");
    // The company column ("Klara AI") must not make someone an AI engineer.
    expect(classifyRoles(participants[0]!)).toEqual(["Software Engineer"]);
    expect(errors).toEqual(["Row 5: Bo Falk was declined, skipped."]);
  });

  it("n8n workflow reports an empty upload", () => {
    expect(runCodeNode({})).toEqual({ participants: [], errors: ["The file is empty."] });
  });

  it("n8n workflow is wired webhook → code, answering with the last node", () => {
    const wf = JSON.parse(read("n8n/matchathon-import.workflow.json"));
    const hook = wf.nodes.find((n: { type: string }) => n.type === "n8n-nodes-base.webhook");
    expect(hook.parameters).toMatchObject({ httpMethod: "POST", responseMode: "lastNode" });
    expect(wf.connections[hook.name].main[0][0].node).toBe("Parse participants");
  });

  it("accepts the workflow's output unchanged and drops malformed records", () => {
    expect(toParticipantImport(expected)).toEqual(expected);
    const r = toParticipantImport({
      participants: [{ id: "x" }, null, expected.participants[0]],
      errors: [],
    });
    expect(r.participants).toHaveLength(1);
    expect(r.errors[0]).toMatch(/2 record/);
  });
});

describe("n8n client", () => {
  it("is off unless VITE_N8N_IMPORT_URL is set", () => {
    expect(n8nImportUrl({})).toBeNull();
    expect(n8nImportUrl({ VITE_N8N_IMPORT_URL: " https://n8n.example/webhook/x " })).toBe(
      "https://n8n.example/webhook/x",
    );
  });

  it("posts the CSV and returns validated participants", async () => {
    const fetchFn = vi.fn(async () => new Response(JSON.stringify(expected)));
    const r = await processCsvWithN8n(
      "https://n8n/x",
      csv,
      "a.csv",
      fetchFn as unknown as typeof fetch,
    );
    expect(r).toEqual(expected);
    const [, init] = fetchFn.mock.calls[0] as unknown as [string, RequestInit];
    expect(init.method).toBe("POST");
    expect(JSON.parse(init.body as string)).toEqual({ csv, filename: "a.csv" });
  });

  it("explains failures", async () => {
    const down = (async () => {
      throw new TypeError("fetch failed");
    }) as unknown as typeof fetch;
    await expect(processCsvWithN8n("https://n8n/x", csv, "a.csv", down)).rejects.toThrow(
      /reach n8n/,
    );
    const notFound = (async () =>
      new Response(JSON.stringify({ message: "webhook not registered" }), {
        status: 404,
      })) as unknown as typeof fetch;
    await expect(processCsvWithN8n("https://n8n/x", csv, "a.csv", notFound)).rejects.toThrow(
      "n8n: webhook not registered",
    );
  });
});
