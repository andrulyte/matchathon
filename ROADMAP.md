# Matchathon roadmap

The first version is a **demo** of the core event-day story. This file
lists what the full product specification asks for that is not built yet.

## Built (demo)

All calculations run in n8n (`n8n/matchathon.workflow.json`, built from
`n8n/engine/`). The full demo sequence works with fictional data:

1. Open the demo event **Stockholm AI — Hack4Good** (60 registrations, 50 seats, 3 challenges).
2. Upload registrations as CSV (template or Luma guest export).
3. Classify skills with keyword rules (several roles per person).
4. Explore the skill-similarity network: Jaccard similarity, Louvain communities and a reproducible force layout. Three views: skill communities, assigned teams, live attendance.
5. Set venue capacity, team sizes, challenges and per-team requirements (mandatory or preferred).
6. Generate teams with a deterministic constraint-aware local search, with explanations when mandatory requirements cannot be met.
7. Review team cards and the skill coverage matrix. Export teams as CSV.
8. Upload attendance as CSV (matched by participant id or email, never by name) or press **Simulate event day**.
9. Missing people fade in the network. Broken teams and skill shortages are listed.
10. **Reoptimise teams** using checked-in people only, with a penalty for every move, then compare before and after and accept or reject.

## Next: persistence and accounts

Database schema changes follow the rules in AGENTS.md.

Already built in the parallel editor session, not yet used by the UI:

- `events` table (one JSON document per event, owner-only row-level security), host `profiles`, and the `participant_self` function that shows a verified participant their published team.
- Server functions in `src/lib/events.functions.ts`: `listEvents`, `saveEvent` (validates teams before publishing) and `callAutomation` (n8n Cloud webhooks with a shared secret).
- Saved format and schema in `src/lib/event-model.ts`.

Still to do:

- Supabase tables: users, organisations, events, participants, skills, participant skills, challenges, challenge requirements, registrations, attendance records, teams, team members, matching configurations, optimisation runs, published assignments, integration settings. Every event-related row carries an event id.
- Email and password login for hosts. Row-level security. Several organisers per event with roles.
- **My Events** dashboard: create, edit, duplicate, archive and delete events, and reuse old configurations.
- History of team configurations and attendance, including every accepted reoptimisation.

## Participant portal

- Access with an event code and verified identity.
- Own team, challenge description, teammates and their relevant skills. No private contact details or registration answers.
- Notice when a published assignment changes.
- Requires published assignments, so it comes after persistence.

## Registration import

- Drag-and-drop upload, file preview, manual column mapping.
- Missing-value and duplicate detection, import validation report.
- Add, edit and remove participants by hand.
- Extra fields: professional title, years of experience, registration timestamp.
- Keep the original registration answers next to the processed classification.

## Skill classification

- AI classification of free-text profiles through n8n, into the full category list (frontend/backend/full-stack, AI and ML engineer, data analyst, product owner, entrepreneur, communication and pitching, and so on).
- Separate professional background, technical skills, roles, experience level and domain expertise.
- Flag ambiguous classifications for review. Let hosts correct them and add custom categories.
- Never invent skills that were not reported.

## Skill network

- Filters by skill, experience, challenge, team and attendance.
- Node size control, cluster labels on the canvas, animated transitions between views.
- Consider D3 (or a web worker) if events grow beyond a few hundred people. The current layout is O(n²) per step.

## Challenges and selection

- Per challenge: objectives, minimum teams, participant capacity, own team sizes, domain expertise, priority.
- Custom role groups (today: six presets) and an option that one person may not fill several requirements.
- Flag incompatible challenge, venue and team-size settings before matching.
- Configurable selection priorities: skill coverage, professional and experience diversity, challenge preferences.
- Suggest a waitlisted replacement who complements the team when someone cancels.

## Team optimisation

- Priority sliders for the objective weights.
- Lock participants and whole teams.
- Generate and compare alternative configurations. Regenerate selected teams only.
- Reassign challenges during reoptimisation. Pull checked-in waitlisted people in as replacements.
- Optional exact solver (MIP or CP, for example HiGHS on a server) with proven optimality, keeping the current heuristic as a fast default.

## Team builder

- Rename teams, drag and drop or swap people, change a team's challenge.
- Revalidate after every manual change (the validation exists, the editing UI does not).
- Approve and publish teams to participants.

## Live attendance

- Manual check-in by the host, preventing duplicates.
- Check-in deadline. Only call someone a no-show after it.
- Show check-in times per person.
- Luma QR check-in through n8n, once Luma's API and permissions allow it.

## Overview and design

- Sidebar navigation and an overview with charts: backgrounds, skills, experience levels, challenge preferences, attendance rates, team skill coverage.
- Landing page with **Host** and **Participant** entry points.
- Dark mode toggle and a mobile layout pass.

## n8n engine

- Authenticate the webhooks (Header Auth) and call them from a server function with the secret held server-side, not from the browser.
- Save results per event in the database once persistence exists, so a reload does not recalculate.
- AI skill classification as an n8n step before the engine (see Skill classification).
- Notifications after reoptimisation (Slack or email) as n8n steps.
- If events grow large, run the plan operation once per change instead of the skill network on every recalculation.

## Editor session checklist

The task list from the parallel editor session (previously `roadmap.md`):

- [x] Rename the app to Matchathon.
- [ ] Secure host access and verified participant access (database and server side done, screens missing).
- [ ] Save independent events, registrations, configurations and assignments in Cloud (server side done, screens missing).
- [ ] CSV preview and mapping, editable skill classifications. (Richer challenges with requirements: done.)
- [x] Interactive skill network with a consistent layout across attendance and team views.
- [ ] Deterministic validated optimisation, locks, manual moves and approval. (Optimisation, validation and approval: done. Locks and manual moves: not yet.)
- [x] Attendance import and approval-based reshuffling with comparison. (Manual check-in: not yet.)
- [ ] Participant team view and configurable n8n integration points (server side done, screens missing).
- [x] Fictional 60-person, 50-seat demonstration. (Dark mode toggle: not yet.)
- [ ] Verify the saved host workflow end to end.

## Known limitations of the demo

- Nothing is saved. A reload resets everything and recalculates in n8n.
- Without a running n8n workflow the app cannot calculate anything.
- Skills are classified with keyword rules, so unusual wording can be missed.
- A Luma guest export has one skill per person and no experience level or preferences, so its network has few communities.
- The optimiser is a heuristic. It explains what it cannot satisfy but does not prove optimality.
