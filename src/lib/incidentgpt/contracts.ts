/**
 * PROPOSED UI data contracts for the IncidentGPT FastAPI backend.
 *
 * These describe the shapes the presentation layer renders. They are NOT the
 * authoritative API schema: Claude Code owns the real contracts and should
 * reconcile (rename/extend) these against the FastAPI response models.
 * Timestamps are ISO-8601 strings; percentages are 0-100.
 */

export type Severity = "sev1" | "sev2" | "sev3" | "sev4";
export type IncidentStatus = "open" | "investigating" | "mitigated" | "resolved";
export type Health = "healthy" | "degraded" | "down" | "unknown";

export interface MetricPoint { t: string; v: number }
export interface MetricSeries { key: string; label: string; unit: "%" | "MB/s" | "req/s" | "ms" | string; points: MetricPoint[] }

export interface IncidentSummary {
  id: string;
  title: string;
  severity: Severity;
  status: IncidentStatus;
  service: string;
  namespace: string;
  cluster: string;
  startedAt: string;
  resolvedAt?: string | null;
  rootCauseSummary?: string | null;
  topHypothesisConfidence?: number | null; // 0-1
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
  source: "log" | "metric" | "trace" | "k8s_event";
  at: string;
  resource: string; // e.g. pod/payments-api-7d9
  excerpt: string;
}

export interface Hypothesis {
  id: string;
  title: string;
  confidence: number; // 0-1
  origin: "rules" | "ai" | "hybrid";
  explanation?: string | null;
  evidenceIds: string[];
}

export type PipelineStageId = "ingest" | "detect" | "correlate" | "rank" | "reason" | "propose";
export interface PipelineStage { id: PipelineStageId; label: string; status: "done" | "running" | "pending" | "failed"; durationMs?: number | null }

export interface TopologyNode { id: string; label: string; kind: "ingress" | "service" | "database" | "queue" | "external"; health: Health }
export interface TopologyEdge { from: string; to: string; degraded?: boolean }
export interface TopologyGraph { nodes: TopologyNode[]; edges: TopologyEdge[] }

export interface PolicyVerdict { allowed: boolean; reasons: string[]; blastRadius: "pod" | "deployment" | "namespace" }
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

export interface IncidentDetail extends IncidentSummary {
  pipeline: PipelineStage[];
  timeline: TimelineEvent[];
  evidence: Evidence[];
  hypotheses: Hypothesis[];
  metrics: MetricSeries[];
  topology: TopologyGraph;
  aiExplanation?: string | null; // only rendered when supplied by backend
  remediations: RemediationProposal[];
}

export interface ServiceHealth { name: string; namespace: string; health: Health; errorRate: number; p95Ms: number; rps: number }
export interface NodeHealth { name: string; cluster: string; health: Health; cpu: number; memory: number; pods: number; podCapacity: number; kubelet: string }
export interface ClusterHealth { name: string; region: string; health: Health; nodes: number; nodesReady: number; pods: number; version: string }

export interface OverviewSnapshot {
  healthScore: number; // 0-100
  activeIncidents: number;
  resolved24h: number;
  mttrMinutes: number | null;
  severityCounts: Record<Severity, number>;
  cpu: MetricSeries;
  memory: MetricSeries;
  networkIn: MetricSeries;
  networkOut: MetricSeries;
  clusters: ClusterHealth[];
  services: ServiceHealth[];
  recentIncidents: IncidentSummary[];
}

export interface InfrastructureSnapshot {
  clusters: ClusterHealth[];
  nodes: NodeHealth[];
  services: ServiceHealth[];
  topology: TopologyGraph;
}
