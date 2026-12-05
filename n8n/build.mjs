// Copies the engine (n8n/engine/*.ts) into the Code nodes of
// n8n/matchathon.workflow.json: one webhook and one Code node per operation.
//
//   npm run n8n:build
//
// Nodes are found by webhook path and by the "matchathon-engine:<operation>"
// line in the Code node, so nodes you add, rename or move in n8n are kept.
// Only the engine code is replaced. Missing operations get new nodes.
import { createHash, randomUUID } from "node:crypto";
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "vite";

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, "..");
export const WORKFLOW = path.join(here, "matchathon.workflow.json");

/** Operation → [export in operations.ts, Code node name]. Keep in step with ENGINE_OPERATIONS. */
export const OPERATIONS = {
  participants: ["participants", "Read participants CSV"],
  plan: ["plan", "Select participants and form teams"],
  attendance: ["attendance", "Read attendance CSV"],
  simulate: ["simulate", "Simulate event day"],
  "event-day": ["eventDay", "Check teams against attendance"],
  reoptimise: ["reoptimise", "Reoptimise teams"],
};

export const webhookPath = (op) => `matchathon/${op}`;
export const marker = (op) => `// matchathon-engine:${op}`;
export const sha = (s) => createHash("sha256").update(s).digest("hex").slice(0, 16);

/** Hash of every engine source file, so tests can tell when a rebuild is due. */
export function sourceHash() {
  const dir = path.join(here, "engine");
  const files = [
    ...readdirSync(dir)
      .filter((f) => f.endsWith(".ts"))
      .sort()
      .map((f) => path.join(dir, f)),
    path.join(root, "src/lib/types.ts"),
  ];
  return sha(files.map((f) => readFileSync(f, "utf8")).join("\0"));
}

/** Splits a Code node into its header fields and the code after the header. */
export function readCodeNode(jsCode) {
  const [head, ...rest] = jsCode.split("\n// ---\n");
  const field = (k) => head.match(new RegExp(`^// ${k}: (\\S+)$`, "m"))?.[1];
  return { source: field("source"), code: field("code"), body: rest.join("\n// ---\n") };
}

async function bundle(op) {
  const [exportName] = OPERATIONS[op];
  const dir = mkdtempSync(path.join(tmpdir(), "matchathon-"));
  const entry = path.join(dir, "entry.ts");
  const ops = path.join(here, "engine/operations.ts");
  writeFileSync(entry, `export { ${exportName} as run } from ${JSON.stringify(ops)};\n`);
  const out = await build({
    configFile: false,
    logLevel: "silent",
    root: dir,
    build: {
      write: false,
      minify: false,
      lib: { entry, formats: ["iife"], name: "matchathon", fileName: () => "engine.js" },
    },
  });
  rmSync(dir, { recursive: true, force: true });
  const chunk = [out].flat()[0].output.find((o) => o.type === "chunk");
  return chunk.code.trim();
}

function codeNode(op, engine, source) {
  const body = [
    engine,
    "",
    "const body = $input.first().json.body ?? {};",
    "try {",
    "  return [{ json: matchathon.run(body) }];",
    "} catch (e) {",
    "  return [{ json: { error: e instanceof Error ? e.message : String(e) } }];",
    "}",
  ].join("\n");
  return [
    marker(op),
    `// Generated from n8n/engine/ by "npm run n8n:build". Do not edit this code in n8n:`,
    "// change the TypeScript in the repo, rebuild and import the workflow again.",
    `// Input: POST /webhook/${webhookPath(op)} with a JSON body. Output: the result or { error }.`,
    `// source: ${source}`,
    `// code: ${sha(body)}`,
    "// ---",
    body,
  ].join("\n");
}

async function main() {
  const wf = existsSync(WORKFLOW)
    ? JSON.parse(readFileSync(WORKFLOW, "utf8"))
    : {
        name: "Matchathon engine",
        nodes: [],
        connections: {},
        settings: { executionOrder: "v1" },
        pinData: {},
      };
  const source = sourceHash();
  let row = 0;
  for (const op of Object.keys(OPERATIONS)) {
    const [, title] = OPERATIONS[op];
    const y = row++ * 220;
    let hook = wf.nodes.find(
      (n) => n.type === "n8n-nodes-base.webhook" && n.parameters?.path === webhookPath(op),
    );
    let code = wf.nodes.find(
      (n) => n.type === "n8n-nodes-base.code" && n.parameters?.jsCode?.startsWith(marker(op)),
    );
    if (!hook) {
      hook = {
        parameters: {
          httpMethod: "POST",
          path: webhookPath(op),
          responseMode: "lastNode",
          responseData: "firstEntryJson",
          options: { allowedOrigins: "*" },
        },
        id: randomUUID(),
        name: `POST ${op}`,
        type: "n8n-nodes-base.webhook",
        typeVersion: 2,
        position: [0, y],
        webhookId: randomUUID(),
      };
      wf.nodes.push(hook);
    }
    const jsCode = codeNode(op, await bundle(op), source);
    if (code) code.parameters.jsCode = jsCode;
    else {
      code = {
        parameters: { jsCode },
        id: randomUUID(),
        name: title,
        type: "n8n-nodes-base.code",
        typeVersion: 2,
        position: [300, y],
      };
      wf.nodes.push(code);
      wf.connections[hook.name] ??= { main: [[]] };
      wf.connections[hook.name].main[0].push({ node: code.name, type: "main", index: 0 });
    }
  }
  writeFileSync(WORKFLOW, JSON.stringify(wf, null, 2) + "\n");
  console.log(`Wrote ${path.relative(root, WORKFLOW)} (engine ${source}).`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) await main();
