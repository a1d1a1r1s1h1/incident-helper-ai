# IncidentGPT frontend: UI architecture and design system

## Navigation (new app shell, existing pages kept)

```text
Sidebar
  Overview        /dashboard            ops dashboard
  Incidents       /incidents            searchable list
                  /incidents/$id        investigation workspace + remediation panel
  Infrastructure  /infrastructure       clusters, nodes, services, topology
  Log triage (beta) /chat               existing chat, labeled "standalone, not live diagnosis"
  Clusters        /clusters             existing ingest setup
Top bar: backend connection status pill, Demo data badge, time range picker
```

All new pages go under the existing signed-in area. Landing, sign-in, chat and clusters stay as they are (chat gets a "beta / standalone" note).

## Data mode (no fabricated live data)

- A single data-source switch: `live` (default) or `fixtures`.
- Fixtures turn on only via `VITE_INCIDENTGPT_FIXTURES=true` or `?fixtures=1` (stored in session).
- Live mode with no backend configured shows a clear "Backend not connected" state, never demo data. Request errors show an error state, never fall back.
- Fixture mode shows a persistent amber "DEMO DATA" banner and badges on every card.

## Data contracts for Claude Code

`src/lib/incidentgpt/contracts.ts`: TypeScript types the UI needs (Incident, IncidentSummary, TimelineEvent, Hypothesis, Evidence, MetricSeries, ClusterHealth, NodeHealth, ServiceHealth, TopologyGraph, RemediationProposal, PolicyVerdict, PipelineStage). Marked as proposed, to be reconciled with FastAPI schemas.
`src/lib/incidentgpt/source.ts`: hooks (`useIncidents`, `useIncident`, `useOverview`, `useInfrastructure`) with a `TODO(claude-code)` live adapter that throws "not connected"; fixtures in `src/lib/incidentgpt/fixtures/` (explicitly named, realistic values).

## Design system

- Keep the current dark palette; add semantic tokens for severity (sev1–sev4), status (open, investigating, mitigated, resolved), health (healthy, degraded, down, unknown) and chart series.
- Shared components: StatCard, SeverityBadge, StatusBadge, HealthDot, TimeSeriesChart (recharts), Sparkline, DataState (loading/empty/error/disconnected), DemoBadge, PipelineStepper, Timeline, EvidenceList, HypothesisCard, TopologyMap (simple SVG layered graph), RemediationCard (approve/reject disabled with "awaiting backend approval API").
- Keyboard focus rings, aria labels, accessible contrast; restrained motion (fade/slide only).

## Pages

1. Overview: health score, active/resolved counts, severity breakdown, CPU/memory and network charts, cluster/node health grid, service health table, recent incidents.
2. Incidents: search, severity/status/service filters, sortable table, links to detail.
3. Investigation: header (sev, status, duration), diagnosis pipeline stepper, timeline, correlated logs/metrics/events tabs, ranked hypotheses with evidence, topology, AI explanation only when supplied, remediation panel (disabled).
4. Infrastructure: clusters, nodes table, services, topology.

## Not in scope

No new database tables, no backend endpoints, no real remediation, no changes to auth or integration files.
