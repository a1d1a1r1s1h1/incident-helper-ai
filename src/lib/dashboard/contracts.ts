/**
 * PROPOSED data contracts for the operations dashboard (UI-side only).
 *
 * The IncidentGPT backend does not expose telemetry or topology yet. These shapes are
 * what the dashboard components render; Claude Code should map the real API onto them
 * (or replace them) when those endpoints exist. Nothing here fetches data.
 */

export type HealthStatus = "healthy" | "degraded" | "critical" | "unknown";
export type Severity = "critical" | "high" | "medium" | "low";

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
  services: { healthy: number; unhealthy: number };
};

export type TopologyNode = {
  id: string;
  kind: "cluster" | "node" | "service";
  name: string;
  status: HealthStatus;
};
/** Relationships exactly as supplied by the data source. The UI never infers edges. */
export type TopologyEdge = { from: string; to: string };

export type TelemetrySnapshot = {
  asOf: string;
  clusters: { name: string; available: boolean }[];
  cpu: ResourceSeries;
  memory: ResourceSeries;
  network: NetworkSeries;
  kube: KubeHealth;
  topology: { nodes: TopologyNode[]; edges: TopologyEdge[] };
};

/** Incident row the dashboard panel renders. Severity/cluster/namespace are optional
 * because the current backend summary does not provide them. */
export type DashboardIncident = {
  id: string;
  title: string;
  workload: string | null;
  namespace: string | null;
  cluster: string | null;
  severity: Severity | null;
  state: "active" | "past";
  stage: string;
  rootCause: string | null;
  detectedAt: string;
};

export type ActivityEvent = {
  id: string;
  type: string;
  at: string;
  incidentId: string;
  label: string;
};
