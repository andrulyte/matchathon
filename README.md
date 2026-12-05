# Matchathon

**Connecting skills. Building better teams.**

Matchathon helps hackathon organisers pick participants when registrations
exceed capacity, see the skills in the room as a network, form balanced teams,
and repair those teams on the day when people don't show up.

> **Status: demo.** The matching engine runs in n8n; the app shows the results.
> Nothing is saved yet: there is no database, login or Luma connection. See [ROADMAP.md](ROADMAP.md).

## Try the demo

The app opens with the fictional event **Stockholm AI — Hack4Good**:
60 registrations, 50 seats, teams of 4–5 and three challenges.

1. **Skill network.** Explore skill communities, then switch to *Assigned teams*.
2. **Teams.** Read the team cards and the skill coverage matrix. Export as CSV.
3. **Event day.** Press **Simulate event day**. Missing people fade in the
   network, and broken teams and skill shortages are listed.
4. Press **Reoptimise teams**, compare before and after, and accept or reject.

Sample registration and attendance CSVs can be downloaded in the app.

## How it works

Every calculation runs in **n8n**. The app sends the event data to the
Matchathon workflow and shows what comes back. There is no fallback in the
browser, so the app needs the workflow to be running (see [n8n/README.md](n8n/README.md)).

| Part | n8n operation | Method |
| --- | --- | --- |
| Registration import | `participants` | Template CSV or Luma guest export. Declined guests and duplicates are skipped. |
| Participant selection | `plan` | Overrides, then confirmed attendance, then registration order. Every decision is explained. |
| Team optimisation | `plan` | Deterministic local search over moves and swaps. Mandatory requirements dominate the objective. |
| Skill network | `plan` | Jaccard similarity of roles and skills, Louvain communities, reproducible force-directed layout. |
| Attendance | `attendance`, `simulate`, `event-day` | CSV import matched by participant id or email, simulated event day, broken teams and skill shortages. |
| Reoptimisation | `reoptimise` | Starts from the current teams and charges a cost per moved person. |

The engine is TypeScript in `n8n/engine/`, built into the workflow's Code nodes
with `npm run n8n:build`. Shared types are in `src/lib/types.ts`, and the app's
n8n client is `src/lib/n8n.ts`.

## Development

```sh
npm i
npm run dev        # start the app (needs VITE_N8N_URL in .env.local)
npm test           # run the tests (they run the workflow file, no n8n needed)
npm run n8n:build  # after changing n8n/engine/: rebuild the workflow
```

Rules for contributors and AI agents are in [AGENTS.md](AGENTS.md).

## Contributors

- Ieva Andrulyte ([@andrulyte](https://github.com/andrulyte))
- SmilingSweetSwede ([@SmilingSweetSwede](https://github.com/SmilingSweetSwede))

## License

MIT. See [LICENSE](LICENSE).
