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
- **The engine runs in n8n.** Participant selection, team matching, the skill network, attendance checks and reoptimisation live in `n8n/engine/` as pure, deterministic TypeScript, and run in n8n as the Code nodes of `n8n/matchathon.workflow.json`. The app has no local fallback: it calls n8n through src/lib/n8n.ts and only shows results.
- Engine tests are in src/test/matching.test.ts, network.test.ts and attendance.test.ts. src/test/n8n.test.ts runs every operation through the workflow file and checks it matches the engine source. Never hardcode team assignments, network edges or communities: compute them from participant data.
- The demo event in src/lib/demo-data.ts is fictional. Keep real participant data out of the repo.
- Planned work is in ROADMAP.md. Update it when you build or drop an item.

### Keep it portable to SvelteKit
This app may later move into map_framework2, whose front end is Svelte + TypeScript.
- Shared types and constants (`Participant`, `EventConfig`, `Team`, the engine request and response shapes) are defined once in src/lib/types.ts. Do not redefine them in components or in the engine.
- API clients, validation and formatting (src/lib/n8n.ts, src/lib/csv-export.ts) go in `src/lib/` as plain TypeScript. Files there must not import React, TanStack, `@/components` or `@/routes`. Read `import.meta.env` only through small functions that take the env as a parameter (see `n8nEngineUrl` in src/lib/n8n.ts).
- Routes and components only hold UI state and markup, and call `src/lib`. A calculation on participants or teams belongs in the engine, not in a handler.
- Do not add React-only libraries for data or state (Redux, React Query, Zustand and similar). Plain fetch plus `src/lib` clients ports directly to SvelteKit load functions.
- shadcn/ui components in src/components/ui are fine for the UI, but do not put domain logic in them.

### The n8n engine
- `n8n/engine/` may import only its own files and `src/lib/types.ts`. Routes, components and other `src/lib` files must not import from `n8n/engine/` (checked by src/test/n8n.test.ts). The one exception is src/lib/events.functions.ts, which re-checks teams on the server before publishing.
- After changing `n8n/engine/` or `src/lib/types.ts`, run `npm run n8n:build`, then `npm test`. Never edit the generated engine code in the workflow file or in n8n: the tests detect it.
- Nodes added in n8n around the engine are kept by the build. Export the workflow from n8n and replace the file, keeping each path's last answer in the `EngineResponses` shape.
- The app reads the engine's base URL from `VITE_N8N_URL` and validates every response in src/lib/n8n.ts before using it. This is separate from Lovable's native connectors described above.
- Do not put n8n credentials, Header Auth values or API keys in browser code or in the workflow file. They live in n8n's credential store, or in server-side secrets if a server function calls n8n.

### Shared contract
- `contracts/fixtures/participants.csv` and `luma.csv` must give `*.expected.json` from the workflow's participants operation. Regenerate the expected files with the command in contracts/README.md; do not edit them by hand.
- Run `npm test` before pushing.

### Requirements carried over from map_framework2
- Licenses: npm dependencies must be MIT, BSD-2-Clause, BSD-3-Clause, Apache-2.0 or ISC. GPL, AGPL, LGPL, CC-BY-SA and proprietary or source-available licenses are not allowed. Check with `npm info <pkg> license` before adding.
- n8n itself uses the Sustainable Use License (source-available). It is used only as a separate, self-hosted or cloud tool reached over HTTP. Do not add n8n packages as dependencies, and do not bundle or resell n8n as part of this product. Our engine code in the workflow is our own (MIT).
- Keep the app lightweight: no heavy dependencies for small tasks.
