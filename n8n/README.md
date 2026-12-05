# Matchathon engine in n8n

All matching runs in n8n. The app sends each calculation to the workflow in
`matchathon.workflow.json` and only shows the results. There is no fallback in
the browser: without n8n, the app asks you to connect it.

## Operations

One webhook and one Code node per operation. Each takes a JSON body and
answers with the result, or with `{ "error": "..." }`.

| Webhook (POST) | Code node | Does |
| --- | --- | --- |
| `/webhook/matchathon/participants` | Read participants CSV | Registration CSV or Luma guest export → participants |
| `/webhook/matchathon/plan` | Select participants and form teams | Seat selection, waitlist, teams, skill network |
| `/webhook/matchathon/attendance` | Read attendance CSV | Check-ins matched by participant id or email |
| `/webhook/matchathon/simulate` | Simulate event day | Reproducible no-shows and cancellations |
| `/webhook/matchathon/event-day` | Check teams against attendance | Broken teams and skill shortages |
| `/webhook/matchathon/reoptimise` | Reoptimise teams | Repairs teams for the people checked in |

Request and response shapes are `EngineRequests` and `EngineResponses` in
`src/lib/types.ts`. The app checks every answer in `src/lib/n8n.ts`.

## Set up

1. In n8n, open **Overview → Open instance**, then **Create workflow →
   ⋯ → Import from File** and choose `n8n/matchathon.workflow.json`.
   On a Mac, press **⌘ + Shift + G** in the file window to type the path.
2. Click **Save**, then switch the workflow to **Active**.
3. Open any webhook node and copy its **Production URL**. Remove the operation
   at the end: `https://you.app.n8n.cloud/webhook/matchathon/plan` becomes
   `https://you.app.n8n.cloud/webhook/matchathon`.
4. In the repo folder, put it in `.env.local`:
   ```
   VITE_N8N_URL=https://you.app.n8n.cloud/webhook/matchathon
   ```
5. Restart `npm run dev`. The status bar under the tabs says
   "Engine: n8n (connected)". Every run shows under **Executions** in n8n.

The webhooks accept calls from any website (CORS `*`) so the same workflow
works for local and published versions of the app. To restrict that, set
**Options → Allowed Origins (CORS)** on each webhook.

## Changing the engine

The Code nodes are generated from the TypeScript in `n8n/engine/`. Do not
edit them in n8n: the tests detect hand edits and fail.

1. Change `n8n/engine/*.ts` (and `src/lib/types.ts` if the contract changes).
2. Run `npm run n8n:build`. It rewrites only the engine Code nodes in
   `matchathon.workflow.json` and keeps everything else.
3. Run `npm test`.
4. Import the workflow into n8n again and activate it. Deactivate or delete the
   old copy first, since two active workflows cannot share a webhook path.

## Adding your own nodes

You can add steps around the engine in n8n, for example AI skill
classification before **Read participants CSV**, or a Slack message after
**Reoptimise teams**. Rules:

- The last node of each path must still answer in the same shape.
- Export the workflow (**⋯ → Download**) and replace `matchathon.workflow.json`.
- `npm run n8n:build` finds engine nodes by their first line
  (`// matchathon-engine:<operation>`) and webhooks by path, so renamed or
  moved nodes are kept.

## Security

The webhook URLs end up in browser code, so anyone using the app can find and
call them. That is fine for the fictional demo data. For real participant data,
add **Header Auth** to the webhooks and call them from a server function that
holds the header value as a secret, or keep n8n on a private network. Also check
that your n8n region (for example EU) fits where participant data may be stored.

Each calculation is one n8n execution. Changing settings in the app
recalculates after a short pause, so a demo run uses roughly 10–30 executions.
