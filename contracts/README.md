# Participant contract fixtures

`fixtures/participants.csv` must parse to `fixtures/participants.expected.json`
in both places that handle CSVs:

- in the browser: `parseParticipantsCsv` in `src/lib/matching.ts`
- in n8n: the Code node in `n8n/matchathon-import.workflow.json`

`src/test/n8n.test.ts` checks both.

Generate the expected file from the browser parser. Do not edit it by hand:

```sh
node --experimental-strip-types -e '
import("./src/lib/matching.ts").then(({ parseParticipantsCsv }) => {
  const fs = require("node:fs");
  const r = parseParticipantsCsv(fs.readFileSync("contracts/fixtures/participants.csv", "utf8"));
  fs.writeFileSync("contracts/fixtures/participants.expected.json", JSON.stringify(r, null, 2) + "\n");
})'
```
