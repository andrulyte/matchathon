# n8n workflows

Matchathon hands CSV processing to n8n. The app does not run n8n itself. Use your own
n8n instance, either self-hosted or n8n Cloud.

## matchathon-import.workflow.json

**Receive CSV** (Webhook, `POST /webhook/matchathon-import`) → **Parse participants**
(Code). The workflow returns the last node's output to the app.

- **Request:** `{"csv": "<file contents>", "filename": "registrations.csv"}`
- **Response:** `{"participants": [...], "errors": [...]}`, in the shape of
  `Participant` in `src/lib/matching.ts`.

### Set up

1. In n8n, go to **Workflows → Import from File** and choose `matchathon-import.workflow.json`.
2. Open **Receive CSV → Options → Allowed Origins (CORS)** and enter the app's
   origins, for example `http://localhost:8080` and your preview and
   published URLs.
3. Activate the workflow and copy the **Production URL** from the Webhook node.
4. Give the app that URL as `VITE_N8N_IMPORT_URL`, locally in `.env.local` or
   in the hosting environment's settings. Uploaded CSVs then go to n8n. Without the
   variable, the app parses CSVs in the browser as before.

### Change the processing

Add nodes after **Parse participants** for deduplication, enrichment, AI
classification and similar steps. The last node must still return one item
with `{ participants, errors }`.

When you change the workflow in n8n, export it (**⋯ → Download**), replace the
file here, and run `npm test`. `src/test/n8n.test.ts` runs the Code node
against `contracts/fixtures/`, so any change in output shows up as a failing
test. If you mean to change the output, change it on purpose: update
`parseParticipantsCsv` in `src/lib/matching.ts` too and regenerate the
expected file (see `contracts/README.md`).

### Security

The webhook URL ends up in browser code, so anyone using the app can see it.
CORS only stops other websites from calling it from a browser. It does not stop
other callers. For real participant data, either:
- add **Header Auth** to the Webhook node and call it from a server function
  that holds the header value as a server-side secret, or
- keep n8n on a private network.
