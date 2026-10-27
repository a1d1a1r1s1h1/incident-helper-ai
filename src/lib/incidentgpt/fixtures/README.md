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

Two more files are **not recordings**: `incident-detail-ai.json` and `incident-detail-fallback.json` are the
backend's own response builder (`api/v1/views.detail_from_record`, with `INCIDENTGPT_DIAGNOSIS_MODE=ai`) run over
a synthetic incident, one the AI diagnosed and one where the AI timed out and the rules answered, with what the
incident memory recalls (seven past occurrences; none). They carry the wire shape of ADR-010 and ADR-011 until a
real AI-mode run is recorded, and should be replaced by those recordings then. A test pins them against the
schemas, so a contract change shows up the same way.

`incident-metrics-memory.json` and `incident-metrics-failed-deployment.json` ARE recordings, of
`GET /api/v1/incidents/{id}/metrics`: the backend's own code (`api/v1/incident_metrics.py`) run against this
cluster's live Prometheus on 2026-10-27 for two real incidents, a memory-exhaustion fault (memory reaches about
89.5% of its limit) and a failed rollout (replicas unavailable goes from 0 to 1). Nothing in them is hand-written.

The six recordings are used by the **tests only**: the Zod schemas, the mapper (`mappers.ts`) and the pages are checked
against real data, not hand-written guesses, so a contract change in the backend shows up here. They are
never imported by app code, so they do not ship to the browser (`scripts/check-bundle.mjs` checks).

They are **not** the demo data. The demo data shown in explicit fixture mode (`?fixtures=1` or
`VITE_INCIDENTGPT_FIXTURES=true`) is `src/lib/incidentgpt/fixtures.ts`, which is simulated, labelled
"Demo data" everywhere and makes no backend request. There is no server-side fixture mode, and a failed
live request is never answered with either kind of sample.

To re-record after the backend contract changes, fetch the six endpoints with the service token and
overwrite these files. Do not edit them by hand, and do not put a token in them.
