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

export type DiagnosisState = "pending" | "diagnosed" | "proposed" | "abstained";
export type DiagnosisSource = "rules" | "ai";

/**
 * What an incident's diagnosis is, and who made it (ADR-010): the AI's when it decided, the rules' when
 * the AI did not (a fallback says why in `label` and `fallbackReason`). `null` on an incident from a
 * backend that predates ADR-010, which said nothing about it.
 */
export interface DiagnosisView {
  state: DiagnosisState;
  source: DiagnosisSource;
  /** The backend's label, shown as is. */
  label: string;
  /** Raw category (snake_case); null when nobody named one. */
  category: string | null;
  /** A cause the AI named outside the remediation catalog: shown, never planned from. */
  proposedCause: string | null;
  /** The AI's own rationale. Only ever the AI's: a rules diagnosis has none. */
  explanation: string | null;
  confidence: number | null;
  /** "provider:model" of the run that decided. */
  model: string | null;
  grounded: boolean | null;
  fallbackReason: "ai_failed" | "ungrounded" | "timeout" | "not_run" | null;
  /** Ids of the past cases the AI was shown. History, never evidence. */
  similarCases: string[];
  /** Set when the past could not be read for this diagnosis. */
  casesUnavailable: string | null;
  generatedAt: string | null;
}

/** What the incident memory recalls for an incident like this one (ADR-011). A record of history. */
export interface SeenBeforeView {
  occurrences: number;
  attempts: number;
  lastSeen: string | null;
  /** The past could not be read: shown as that, never as an empty history. */
  unavailable: string | null;
  /** One line, worded only from the fields recalled. */
  text: string;
  /** The most recent past cases, newest first. */
  cases: { id: string; text: string }[];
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
  /** The RULES abstained from naming a cause. What the diagnosis is lives in `diagnosisState`. */
  abstained: boolean;
  /** The diagnosis' category (humanized): the AI's when it decided, the rules' otherwise; null when
   * nobody named one. For a backend that predates ADR-010 it is the rules' top category. */
  rootCauseSummary: string | null;
  /** Where the diagnosis stands (ADR-010). Derived from the rules' fields for an older backend. */
  diagnosisState: DiagnosisState;
  /** Who made it. `"rules"` unless the AI decided. */
  diagnosisSource: DiagnosisSource;
  /** The backend's own label: "rules", "AI diagnosis", "AI abstained", "rules (AI unavailable)", ... */
  diagnosisLabel: string;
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

/**
 * The investigation graph: every stage of the backend's pipeline, each carrying what really
 * happened to THIS incident. The status words are load-bearing -- collapsing any two would
 * let the picture claim work that never happened:
 *
 *   complete     ran, and produced something
 *   empty        ran, and produced nothing
 *   pending      has not run yet, but will
 *   abstained    ran, and declined to conclude
 *   unavailable  not built, or not visible through the read-only API (never "coming next")
 */
export type GraphStatus =
  | "complete"
  | "empty"
  | "pending"
  | "abstained"
  // The remediation stages' real outcomes, as the backend records them: the policy engine
  // refused the plan (denied), a person declined it (rejected), or it ran and did not work
  // (failed). Each is something that happened, so each counts as a stage that was reached.
  | "denied"
  | "rejected"
  | "failed"
  | "unavailable";
export type GraphGroup = "detect" | "telemetry" | "context" | "correlate" | "reason" | "remediate";
export interface GraphNode {
  id: string;
  title: string;
  group: GraphGroup;
  /** Position on the canvas, in grid cells (the view turns these into pixels). */
  column: number;
  row: number;
  status: GraphStatus;
  /** Facts about this incident only, each from a real field. Never a placeholder number. */
  lines: string[];
  /** The furthest stage that actually produced something: where attention belongs. */
  current: boolean;
  /** True for the retrieval and LLM stages when the run's answer was not used as the diagnosis (a
   * fallback to the rules, or an AI still reasoning): nothing it produced went downstream, so the
   * wire out of it is never drawn as live. */
  notUsed?: boolean;
}
export interface PipelineGraph {
  nodes: GraphNode[];
  edges: { from: string; to: string }[];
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

/** One remediation stage as the backend console reports it. Read-only: pending until a person and
 * the cluster actually acted. */
export interface RemediationStageView {
  label: string;
  status: "pending" | "complete" | "abstained" | "denied" | "rejected" | "failed";
  lines: string[];
}

/**
 * One AI reasoning run for an incident: what the model decided, whether its citations were grounded
 * and what it retrieved. When the AI's answer became the diagnosis (ADR-010) `DiagnosisView` says so;
 * when it did not (a fallback to the rules, or still reasoning) the run is shown labelled as not used.
 */
export interface ReasoningRunView {
  provider: string | null;
  model: string | null;
  promptVersion: string | null;
  generatedAt: string | null;
  durationSeconds: number | null;
  /** "confirm_candidate", "abstain", ... as the reasoning engine names it. */
  decision: string | null;
  selectedHypothesis: string | null;
  alternativeHypothesis: string | null;
  confidence: number | null;
  needsMoreData: boolean | null;
  rationale: string | null;
  supportingEvidence: string[];
  contradictoryEvidence: string[];
  /** Whether every id it cited exists in this incident's real evidence. null = not reported. */
  grounded: boolean | null;
  groundingProblems: string[];
  retrieval: {
    enabled: boolean;
    error: boolean;
    chunks: number;
    knowledgeVersions: string[];
  } | null;
  /** The rules' top category, for the side-by-side. null when the rules named none (abstained). */
  rulesCategory: string | null;
  /** Did the LLM pick the same cause as the rules? null when either side named none. */
  agreesWithRules: boolean | null;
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
  /** The investigation graph (the console's "workspace" view), built from this incident's own data. */
  graph: PipelineGraph;
  /** `null` when the event timeline could not be loaded (the rest of the incident still shows). */
  timeline: TimelineEvent[] | null;
  evidence: Evidence[];
  hypotheses: Hypothesis[];
  /** A hypothesis needs at least this score before the backend names a cause. */
  abstainThreshold: number | null;
  narrative: IncidentNarrative | null;
  snapshot: { id: string; hash: string | null } | null;
  /** The incident's own numbers, read from Prometheus by the backend, one series each. `null` when they
   * could not be loaded at all (an older backend, or the call failed); `[]` when Prometheus had nothing. */
  metrics: MetricSeries[] | null;
  /** Names of the series the backend could not read (never drawn as a zero). Empty when none is missing. */
  metricsUnavailable: string[];
  /** The incident's service and the services the backend resolved around it, with health from the
   * infrastructure view ("unknown" where it did not say). `null` when the incident has no service yet. */
  topology: TopologyGraph | null;
  /** The AI's own rationale, when the AI made the diagnosis; `null` otherwise (never a run that was not used). */
  aiExplanation?: string | null;
  /** What the diagnosis is and who made it; `null` when the backend does not say (an older one). */
  diagnosis: DiagnosisView | null;
  /** What the incident memory recalls; `null` when the backend says nothing (older, or no scope yet). */
  seenBefore: SeenBeforeView | null;
  /** Lovable's proposal cards (a command, a blast radius). The backend provides neither: `null`
   * in live data. Approval and execution stay disabled. */
  remediations: RemediationProposal[] | null;
  /** What the backend console planned, allowed, approved, executed and verified: read-only.
   * `null` when the backend does not report it (an older one, or the demo incident). */
  remediationState: RemediationStageView[] | null;
  /** The AI reasoning run recorded for this incident. `null` when none was: the worker is off, has not
   * reached the incident yet, or the backend does not report it. When the AI made the diagnosis
   * (`diagnosis.source === "ai"`) this run is the diagnosis, and `diagnosis` says so. */
  reasoningRun: ReasoningRunView | null;
}

/* ------------------------------------------------------------------------------------
 * Operations dashboard and infrastructure (Lovable's design).
 *
 * The IncidentGPT backend provides NONE of the cluster / node / service / resource /
 * network / topology data these views show, so in live data `telemetry` is `null` and
 * every panel says "unavailable". Only explicit demo fixtures (fixture mode) populate it.
 * ---------------------------------------------------------------------------------- */

export type HealthStatus = "healthy" | "degraded" | "critical" | "unknown";

/** One point in a time series. `t` is an ISO-8601 UTC timestamp. */
export type SeriesPoint = { t: string } & Record<string, number | string>;

export type ResourceSeries = {
  /** Cluster-wide utilisation, percent 0-100, keyed by `cluster`. */
  cluster: SeriesPoint[];
  /** Per-node utilisation, percent 0-100, keys = node names. */
  byNode: SeriesPoint[];
  nodes: string[];
  /** Nodes currently reporting pressure (MemoryPressure / CPU throttling). */
  pressure: string[];
};

export type NetworkSeries = {
  /** rx/tx in MB/s, errors in errors/s. */
  points: { t: string; rx: number; tx: number; errors: number }[];
};

export type KubeHealth = {
  pods: { running: number; pending: number; failed: number; restarting: number };
  nodes: { ready: number; notReady: number };
  deployments: { available: number; degraded: number };
  /** Not provided by the backend: absent in live data. Demo data fills it. */
  services?: { healthy: number; unhealthy: number };
};

export type InfraTopologyNode = {
  id: string;
  kind: "cluster" | "node" | "service";
  name: string;
  status: HealthStatus;
};
/** Relationships exactly as supplied by the data source. The UI never infers edges. */
export type InfraTopologyEdge = { from: string; to: string };

export type TelemetrySnapshot = {
  asOf: string;
  /** The namespace the workloads in `topology` belong to (the topology is not cluster-wide). */
  namespace: string | null;
  clusters: { name: string; available: boolean }[];
  /**
   * Each part is `null` when the backend could not read it: that panel says "unavailable".
   * Never zero or a default. Demo data fills all of them.
   */
  cpu: ResourceSeries | null;
  memory: ResourceSeries | null;
  network: NetworkSeries | null;
  kube: KubeHealth | null;
  topology: { nodes: InfraTopologyNode[]; edges: InfraTopologyEdge[] } | null;
};

/** One entry of the pipeline activity feed: a recorded event of a real incident. */
export interface ActivityEvent {
  id: string;
  /** The backend's event type (e.g. "detected", "correlated"). */
  type: string;
  at: string;
  incidentId: string;
  label: string;
  detail?: string;
}

export interface DashboardSnapshot {
  activeIncidents: number;
  /** Incidents that are no longer recent. This is NOT a count of fixed incidents. */
  pastIncidents: number;
  /** How recent "active" means, in minutes (the backend's window). */
  activeWindowMinutes: number | null;
  recentIncidents: IncidentSummary[];
  /** The most recent active incident's own recorded events; `null` when there is none or it could not be loaded. */
  activity: ActivityEvent[] | null;
  /** Not provided by the backend: `null` in live data. */
  telemetry: TelemetrySnapshot | null;
  /** Whether the backend's database answered, from /api/v1/status. */
  database: "ok" | "unavailable" | null;
}
