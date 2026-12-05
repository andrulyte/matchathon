# Matchathon

**Connecting skills. Building better teams.**

Matchathon helps hackathon organisers pick participants when registrations
exceed capacity, see the skills in the room as a network, form balanced teams,
and repair those teams on the day when people don't show up.

> **Status: local demo.** Everything runs in the browser and is lost on reload.
> There is no database, login or Luma connection yet. See [ROADMAP.md](ROADMAP.md).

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

| Part | Where | Method |
| --- | --- | --- |
| Participant selection | `src/lib/matching.ts` | Overrides, then confirmed attendance, then registration order. Every decision is explained. |
| Team optimisation | `src/lib/matching.ts` | Deterministic local search over moves and swaps. Mandatory requirements dominate the objective. Reoptimisation starts from the current teams and charges a cost per moved person. |
| Skill network | `src/lib/network.ts` | Jaccard similarity of roles and skills, Louvain communities, reproducible force-directed layout. |
| Attendance | `src/lib/attendance.ts` | CSV import matched by participant id or email, duplicate check-ins ignored, simulated event day. |
| CSV processing in n8n | `n8n/`, `src/lib/n8n.ts` | Optional. Set `VITE_N8N_IMPORT_URL` to send uploads to the n8n workflow. |

All logic is plain TypeScript with tests in `src/test/`, so it can move to
another front end (for example SvelteKit) unchanged.

## Development

```sh
npm i
npm run dev     # start the app
npm test        # run the tests
```

Rules for contributors and AI agents are in [AGENTS.md](AGENTS.md).

## Contributors

- Ieva Andrulyte ([@andrulyte](https://github.com/andrulyte))
- SmilingSweetSwede ([@SmilingSweetSwede](https://github.com/SmilingSweetSwede))

## License

MIT. See [LICENSE](LICENSE).
