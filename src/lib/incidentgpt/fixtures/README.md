# Recorded backend responses

These six files are real responses from the IncidentGPT backend's `/api/v1` (a local kind cluster,
recorded 2026-10-15), saved byte-for-byte, so they are deliberately not reformatted:

| File                     | Endpoint                                   |
| ------------------------ | ------------------------------------------ |
| `status.json`            | `GET /api/v1/status`                       |
| `incidents.json`         | `GET /api/v1/incidents`                    |
| `incident-detail.json`   | `GET /api/v1/incidents/{id}`               |
| `incident-events.json`   | `GET /api/v1/incidents/{id}/events`        |
| `infrastructure.json`    | `GET /api/v1/infrastructure`               |
| `metrics-resources.json` | `GET /api/v1/metrics/resources?minutes=10` |

They are used by the **tests only**: the Zod schemas, the mapper (`mappers.ts`) and the pages are checked
against real data, not hand-written guesses, so a contract change in the backend shows up here. They are
never imported by app code, so they do not ship to the browser (`scripts/check-bundle.mjs` checks).

They are **not** the demo data. The demo data shown in explicit fixture mode (`?fixtures=1` or
`VITE_INCIDENTGPT_FIXTURES=true`) is `src/lib/incidentgpt/fixtures.ts`, which is simulated, labelled
"Demo data" everywhere and makes no backend request. There is no server-side fixture mode, and a failed
live request is never answered with either kind of sample.

To re-record after the backend contract changes, fetch the six endpoints with the service token and
overwrite these files. Do not edit them by hand, and do not put a token in them.
