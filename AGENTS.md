<!-- LOVABLE:BEGIN -->
> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Avoid rewriting
> published git history — force pushing, or rebasing/amending/squashing commits
> that are already pushed — as it rewrites history on Lovable's side and the
> user will likely lose their project history.
>
> Commits you push to the connected branch sync back to Lovable and show up in
> the editor, so keep the branch in a working state.

## What Lovable manages

Rules outside this block are the project's own. Change the pieces below in
Lovable, not by hand. With the [Lovable MCP](https://mcp.lovable.dev)
connected, `send_message` asks Lovable to do it; otherwise ask the user to
use the editor.

- **Database.** Do not add or edit `supabase/migrations/` or `drizzle/`.
  Ask Lovable to change the schema.
- **Generated files.** Do not edit a file whose header says it is automatically
  generated.
- **AI gateway.** Keep model calls on Lovable's gateway, and keep
  `LOVABLE_API_KEY` out of browser code.
- **Connectors.** Lovable provides native connectors. `list_connectors` shows
  which are enabled; `add_connector` only returns the dashboard link. When a
  connector is enabled, calls go through the connector gateway and need
  `LOVABLE_API_KEY`. When Lovable does not provide one, users can bring their
  own key and store it in Secrets.
- **Secrets.** Lovable manages them. Do not put secret values in the repo.
<!-- LOVABLE:END -->

## Project rules
- Matching logic lives in pure functions in src/lib/matching.ts with tests in src/test/matching.test.ts — keeps team assignment deterministic and testable.
- The skill network (src/lib/network.ts) and attendance logic (src/lib/attendance.ts) follow the same rule, with tests in src/test/network.test.ts and src/test/attendance.test.ts. Never hardcode team assignments, network edges or communities: compute them from participant data.
- The demo event in src/lib/demo-data.ts is fictional. Keep real participant data out of the repo.
- Planned work is in ROADMAP.md. Update it when you build or drop an item.

### Keep it portable to SvelteKit
This app may later move into map_framework2, whose front end is Svelte + TypeScript.
- Domain logic, parsing, validation and API clients (such as src/lib/n8n.ts) go in `src/lib/` as plain TypeScript. Files there must not import React, TanStack, `@/components` or `@/routes`. Read `import.meta.env` only through small functions that take the env as a parameter (see `n8nImportUrl` in src/lib/n8n.ts).
- Routes and components only hold UI state and markup, and call `src/lib`. If a handler grows logic beyond setting state, move that logic into `src/lib` with a test.
- Shared types (`Participant`, `EventConfig`, `Team`) are defined once in src/lib/matching.ts. Do not redefine them in components.
- Do not add React-only libraries for data or state (Redux, React Query, Zustand and similar). Plain fetch plus `src/lib` clients ports directly to SvelteKit load functions.
- shadcn/ui components in src/components/ui are fine for the UI, but do not put domain logic in them.

### Data processing: n8n
- CSV imports are processed by the n8n workflow in `n8n/matchathon-import.workflow.json`. The app calls it only through src/lib/n8n.ts, and validates the response there before using it.
- The app must keep working without n8n: when `VITE_N8N_IMPORT_URL` is unset, CSVs are parsed in the browser by `parseParticipantsCsv`. This is separate from Lovable's native connectors described above.
- The workflow file in the repo is the source of truth. Change it in n8n, export it, and replace the file. Do not hand-edit node IDs or connections.
- Keep the workflow's response as `{ participants, errors }` in the `Participant` shape. Extra processing goes in nodes before the response, not in the app.
- Do not put n8n credentials, Header Auth values or API keys in browser code or in the workflow file. They live in n8n's credential store, or in Lovable secrets if a server function calls n8n.

### Shared contract
- The participant shape is defined by `Participant` in src/lib/matching.ts. The n8n Code node must produce exactly that shape.
- `contracts/fixtures/participants.csv` must parse to `participants.expected.json` both in the browser and in the n8n Code node. src/test/n8n.test.ts checks both. Generate the expected file from the browser parser (command in contracts/README.md) and do not edit it by hand.
- Run `npm test` before pushing.

### Requirements carried over from map_framework2
- Licenses: npm dependencies must be MIT, BSD-2-Clause, BSD-3-Clause, Apache-2.0 or ISC. GPL, AGPL, LGPL, CC-BY-SA and proprietary or source-available licenses are not allowed. Check with `npm info <pkg> license` before adding.
- n8n itself uses the Sustainable Use License (source-available). It is used only as a separate, self-hosted or cloud tool reached over HTTP. Do not add n8n packages as dependencies, and do not bundle or resell n8n as part of this product.
- Keep the app lightweight: no heavy dependencies for small tasks.
