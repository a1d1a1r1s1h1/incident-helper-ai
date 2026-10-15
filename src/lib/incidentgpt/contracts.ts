/**
 * UI view-model contracts for the IncidentGPT views.
 *
 * These are what the presentation layer renders. They are reconciled with the
 * FastAPI /api/v1 response schemas (src/lib/incidentgpt/schemas.ts, mirroring the
 * backend's docs/api/openapi.json), which are authoritative:
 *
 * - Where the backend supplies a field, it is carried through under the
 *   backend's own meaning (src/lib/incidentgpt/mappers.ts does the translation).
 * - Where it does NOT -- severity, metrics, topology, remediation proposals,
 *   cluster/node/service health, MTTR, a "resolved" status -- the field is `null`
 *   (or an empty list) and the UI says "unavailable". Only explicit demo
 *   fixtures (fixtures.ts, fixture mode only) ever populate them.
 *
 * Timestamps are ISO-8601 strings. A score is 0-1.
 */

/** Demo-only: the backend has no severity, so live data always has `severity: null`. */
export type Severity = "sev1" | "sev2" | "sev3" | "sev4";
/**
 * The backend's only incident states. There is deliberately no "resolved": nothing
 * in the pipeline verifies that an old incident was fixed, so an incident that is
 * no longer recent is "past" (and `agedOut` says no fix was verified).
 */
export type IncidentState = "active" | "past";
export type Health = "healthy" | "degraded" | "down" | "unknown";

export interface MetricPoint {
  t: string;
  v: number;
}
export interface MetricSeries {
  key: string;
  label: string;
  unit: "%" | "MB/s" | "req/s" | "ms" | string;
  points: MetricPoint[];
}

export interface IncidentSummary {
  id: string;
  /** A label built from real fields (failure family + workload); the backend has no incident title. */
  title: string;
  state: IncidentState;
  /** Past, and nothing in the pipeline verified a fix. */
  agedOut: boolean;
  /** Not provided by the backend: `null` in live data. */
  severity: Severity | null;
  /** The workload the incident is about. */
  service: string | null;
  namespace: string | null;
  /** Not provided by the backend's incident list: `null` in live data. */
  cluster: string | null;
  startedAt: string;
  failureFamily: string | null;
  /** The backend's pipeline stage, as it names it (e.g. "DIAGNOSING", "AWAITING APPROVAL"). */
  stage: string;
  abstained: boolean;
  /** The top hypothesis' category, or null when the backend abstained from naming a cause. */
  rootCauseSummary: string | null;
  /** The top hypothesis' weighted-sum score, 0-1. It is not a calibrated probability. */
  topScore: number | null;
  signalCount: number;
}

export interface TimelineEvent {
  id: string;
  at: string;
  kind: "deploy" | "k8s_event" | "log" | "metric_alert" | "detection" | "remediation" | "note";
  title: string;
  detail?: string;
  severity?: "info" | "warn" | "error";
}

export interface Evidence {
  id: string;
  /** "derived" is a feature the backend computed from raw telemetry; the others are raw signals (demo). */
  source: "log" | "metric" | "trace" | "k8s_event" | "derived";
  /** Not every piece of evidence has a point in time (a derived feature spans the whole window). */
  at: string | null;
  /** The source references (live) or the resource (demo). */
  resource: string | null;
  excerpt: string;
}

export interface Hypothesis {
  id: string;
  title: string;
  /** The weighted-sum score, 0-1. It is not a calibrated probability. */
  score: number;
  origin: "rules" | "ai" | "hybrid";
  explanation?: string | null;
  evidenceIds: string[];
}

export interface PipelineStage {
  id: string;
  label: string;
  status: "done" | "running" | "pending" | "failed";
  durationMs?: number | null;
}

export interface TopologyNode {
  id: string;
  label: string;
  kind: "ingress" | "service" | "database" | "queue" | "external";
  health: Health;
}
export interface TopologyEdge {
  from: string;
  to: string;
  degraded?: boolean;
}
export interface TopologyGraph {
  nodes: TopologyNode[];
  edges: TopologyEdge[];
}

export interface PolicyVerdict {
  allowed: boolean;
  reasons: string[];
  blastRadius: "pod" | "deployment" | "namespace";
}
export interface RemediationProposal {
  id: string;
  action: "restart_pod" | "rollback_deployment" | "scale_replicas";
  target: string;
  rationale: string;
  command: string; // dry-run representation only
  policy: PolicyVerdict;
  approval: "pending" | "approved" | "rejected";
  execution: "not_started" | "running" | "succeeded" | "failed";
  verification: "not_started" | "passed" | "failed";
}

export interface IncidentScope {
  pod: string | null;
  node: string | null;
  namespace: string | null;
  deployment: string | null;
  upstreamServices: string[];
  downstreamServices: string[];
}

/** The backend's plain-language reading of an incident (its own narrative module, not an LLM). */
export interface IncidentNarrative {
  headline: string;
  findings: string[];
  verdictSummary: string;
  nextStep: string;
  contradictions: string[];
}

export interface IncidentDetail extends IncidentSummary {
  fingerprint: string;
  scope: IncidentScope | null;
  pipeline: PipelineStage[];
  /** `null` when the event timeline could not be loaded (the rest of the incident still shows). */
  timeline: TimelineEvent[] | null;
  evidence: Evidence[];
  hypotheses: Hypothesis[];
  /** A hypothesis needs at least this score before the backend names a cause. */
  abstainThreshold: number | null;
  narrative: IncidentNarrative | null;
  snapshot: { id: string; hash: string | null } | null;
  /** Not provided by the backend: `null` in live data. */
  metrics: MetricSeries[] | null;
  /** Not provided by the backend: `null` in live data. */
  topology: TopologyGraph | null;
  aiExplanation?: string | null; // only rendered when supplied by backend
  /** Not provided by the read-only API: `null` in live data. Approval and execution stay disabled. */
  remediations: RemediationProposal[] | null;
}

export interface ServiceHealth {
  name: string;
  namespace: string;
  health: Health;
  errorRate: number;
  p95Ms: number;
  rps: number;
}
export interface NodeHealth {
  name: string;
  cluster: string;
  health: Health;
  cpu: number;
  memory: number;
  pods: number;
  podCapacity: number;
  kubelet: string;
}
export interface ClusterHealth {
  name: string;
  region: string;
  health: Health;
  nodes: number;
  nodesReady: number;
  pods: number;
  version: string;
}

export interface OverviewSnapshot {
  /** Not measured by the backend: `null` in live data. */
  healthScore: number | null;
  activeIncidents: number;
  /** Incidents that are no longer recent. This is NOT a count of fixed incidents. */
  pastIncidents: number;
  /** How recent "active" means, in minutes (the backend's window). */
  activeWindowMinutes: number | null;
  /** Not measured by the backend: `null` in live data. */
  mttrMinutes: number | null;
  /** Not provided by the backend: `null` in live data. */
  cpu: MetricSeries | null;
  memory: MetricSeries | null;
  networkIn: MetricSeries | null;
  networkOut: MetricSeries | null;
  clusters: ClusterHealth[] | null;
  services: ServiceHealth[] | null;
  recentIncidents: IncidentSummary[];
  /** Whether the backend's database answered, from /api/v1/status. */
  database: "ok" | "unavailable" | null;
}

export interface InfrastructureSnapshot {
  clusters: ClusterHealth[];
  nodes: NodeHealth[];
  services: ServiceHealth[];
  topology: TopologyGraph;
}
