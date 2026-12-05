# Participant contract fixtures

`fixtures/participants.csv` and `fixtures/luma.csv` must produce
`fixtures/*.expected.json` when sent to the **participants** operation of the
n8n engine (`n8n/matchathon.workflow.json`). `src/test/n8n.test.ts` checks this
by running the workflow's Code node the way n8n does.

Generate the expected files from the built workflow. Do not edit them by hand:

```sh
npm run n8n:build
for f in participants luma; do node -e '
const fs = require("node:fs");
const f = process.argv[1];
const wf = JSON.parse(fs.readFileSync("n8n/matchathon.workflow.json", "utf8"));
const node = wf.nodes.find((n) => n.parameters.jsCode?.startsWith("// matchathon-engine:participants"));
const body = { csv: fs.readFileSync(`contracts/fixtures/${f}.csv`, "utf8") };
const [out] = new Function("$input", node.parameters.jsCode)({ first: () => ({ json: { body } }) });
fs.writeFileSync(`contracts/fixtures/${f}.expected.json`, JSON.stringify(out.json, null, 2) + "\n");
' $f; done
```
