// Runs n8n/matchathon.workflow.json the way n8n does: a request goes into the
// webhook with the matching path, then through the connected Code nodes.
// The last node's first item is the response (responseMode "lastNode").
import { readFileSync } from "node:fs";
import path from "node:path";

export const root = path.resolve(__dirname, "../..");
export const read = (f: string) => readFileSync(path.join(root, f), "utf8");

export interface WfNode {
  name: string;
  type: string;
  parameters: Record<string, unknown> & { path?: string; jsCode?: string };
}
export interface Workflow {
  nodes: WfNode[];
  connections: Record<string, { main: { node: string }[][] }>;
}

export const loadWorkflow = (): Workflow => JSON.parse(read("n8n/matchathon.workflow.json"));

function runCode(jsCode: string, items: { json: unknown }[]): { json: unknown }[] {
  const $input = { first: () => items[0], all: () => items };
  return new Function("$input", jsCode)($input) as { json: unknown }[];
}

/** Sends a request body to /webhook/matchathon/<op> and returns the response body. */
export function runOperation(op: string, body: unknown, wf: Workflow = loadWorkflow()): unknown {
  const hook = wf.nodes.find(
    (n) => n.type === "n8n-nodes-base.webhook" && n.parameters.path === `matchathon/${op}`,
  );
  if (!hook) throw new Error(`No webhook for ${op}.`);
  let items: { json: unknown }[] = [{ json: { body, headers: {}, query: {} } }];
  let name = hook.name;
  for (;;) {
    const next = wf.connections[name]?.main[0]?.[0]?.node;
    if (!next) return items[0]?.json;
    const node = wf.nodes.find((n) => n.name === next)!;
    if (node.type !== "n8n-nodes-base.code") throw new Error(`Unsupported node: ${node.type}`);
    items = runCode(node.parameters.jsCode!, items);
    name = next;
  }
}

/** A fetch that answers like the n8n instance at `base`, by running the workflow. */
export function fakeN8n(base: string): typeof fetch {
  const wf = loadWorkflow();
  return (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    if (!url.startsWith(`${base}/`)) return new Response("{}", { status: 404 });
    const op = url.slice(base.length + 1);
    // JSON round trip, as over HTTP.
    const out = runOperation(op, JSON.parse(String(init?.body ?? "{}")), wf);
    return new Response(JSON.stringify(out), {
      headers: { "Content-Type": "application/json" },
    });
  }) as typeof fetch;
}
