# Recorded backend responses

These four files are real responses from the IncidentGPT backend's `/api/v1` (a local kind cluster,
recorded 2026-10-15), saved byte-for-byte, so they are deliberately not reformatted:

| File                   | Endpoint                            |
| ---------------------- | ----------------------------------- |
| `status.json`          | `GET /api/v1/status`                |
| `incidents.json`       | `GET /api/v1/incidents`             |
| `incident-detail.json` | `GET /api/v1/incidents/{id}`        |
| `incident-events.json` | `GET /api/v1/incidents/{id}/events` |

They are used in two places:

- **Tests.** The Zod schemas and the page components are checked against real data, not hand-written
  guesses, so a contract change in the backend shows up here.
- **Explicit fixture mode.** With `INCIDENTGPT_API_MODE=fixture` the server serves these instead of
  calling the backend, and every page is labelled "Recorded sample data — not live." Only the one
  recorded incident exists in this mode; asking for any other id is "not found".

They are **never** a fallback. If a live request fails, the page shows the failure.

To re-record after the backend contract changes, fetch the four endpoints with the service token and
overwrite these files. Do not edit them by hand, and do not put a token in them.
