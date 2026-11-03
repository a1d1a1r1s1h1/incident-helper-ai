/**
 * DEMO FIXTURES — for UI development only. Never shown unless fixture mode is
 * explicitly enabled, and always labeled "Demo data" in the interface.
 */
import type {
  ActivityEvent,
  DashboardSnapshot,
  IncidentDetail,
  IncidentSummary,
  MetricSeries,
  TelemetrySnapshot,
  TopologyGraph,
} from "./contracts";
import { DEMO_TELEMETRY } from "./demo-telemetry";
import { buildPipelineGraph } from "./pipeline-graph";

const BASE = Date.parse("2026-10-15T14:00:00Z");
const iso = (minAgo: number) => new Date(BASE - minAgo * 60000).toISOString();

function series(
  key: string,
  label: string,
  unit: string,
  base: number,
  amp: number,
  spikeAt = -1,
  spike = 0,
): MetricSeries {
  return {
    key,
    label,
    unit,
    points: Array.from({ length: 48 }, (_, i) => {
      const s =
        spikeAt >= 0 && i >= spikeAt && i < spikeAt + 8
          ? spike * (1 - Math.abs(i - spikeAt - 3) / 6)
          : 0;
      return {
        t: iso((47 - i) * 5),
        v: Math.max(
          0,
          Math.round((base + Math.sin(i / 3.2) * amp + ((i * 37) % 7) - 3 + s) * 10) / 10,
        ),
      };
    }),
  };
}

const topology: TopologyGraph = {
  nodes: [
    { id: "ingress", label: "ingress-nginx", kind: "ingress", health: "degraded" },
    { id: "checkout", label: "checkout-web", kind: "service", health: "degraded" },
    { id: "catalog", label: "catalog-api", kind: "service", health: "healthy" },
    { id: "payments", label: "payments-api", kind: "service", health: "down" },
    { id: "auth", label: "auth-service", kind: "service", health: "healthy" },
    { id: "pg", label: "postgres-payments", kind: "database", health: "degraded" },
    { id: "stripe", label: "card-processor", kind: "external", health: "healthy" },
  ],
  edges: [
    { from: "ingress", to: "checkout", degraded: true },
    { from: "ingress", to: "catalog" },
    { from: "checkout", to: "payments", degraded: true },
    { from: "checkout", to: "auth" },
    { from: "payments", to: "pg", degraded: true },
    { from: "payments", to: "stripe" },
  ],
};

const incidents: IncidentSummary[] = [
  {
    id: "INC-2041",
    title: "payments-api OOMKilled, checkout 504s",
    severity: "sev1",
    state: "active",
    agedOut: false,
    service: "payments-api",
    namespace: "payments",
    cluster: "prod-eu-1",
    startedAt: iso(38),
    failureFamily: null,
    stage: "DIAGNOSING",
    abstained: false,
    diagnosisState: "diagnosed",
    diagnosisSource: "rules",
    diagnosisLabel: "rules",
    signalCount: 1,
    rootCauseSummary: "ReconcileJob in v2.14.0 loads full ledger into heap",
    topScore: 0.86,
  },
  {
    id: "INC-2040",
    title: "Postgres connection pool exhausted",
    severity: "sev2",
    state: "active",
    agedOut: false,
    service: "postgres-payments",
    namespace: "payments",
    cluster: "prod-eu-1",
    startedAt: iso(34),
    failureFamily: null,
    stage: "DIAGNOSING",
    abstained: false,
    diagnosisState: "diagnosed",
    diagnosisSource: "rules",
    diagnosisLabel: "rules",
    signalCount: 1,
    rootCauseSummary: "Crash-looping pods leak connections on restart",
    topScore: 0.71,
  },
  {
    id: "INC-2039",
    title: "Node ip-10-0-14-46 NotReady",
    severity: "sev3",
    state: "past",
    agedOut: true,
    service: "kubelet",
    namespace: "kube-system",
    cluster: "prod-eu-1",
    startedAt: iso(95),
    failureFamily: null,
    stage: "DIAGNOSING",
    abstained: false,
    diagnosisState: "diagnosed",
    diagnosisSource: "rules",
    diagnosisLabel: "rules",
    signalCount: 1,
    rootCauseSummary: "Disk pressure from container logs",
    topScore: 0.64,
  },
  {
    id: "INC-2038",
    title: "catalog-api elevated p95 latency",
    severity: "sev3",
    state: "past",
    agedOut: true,
    service: "catalog-api",
    namespace: "shop",
    cluster: "prod-us-1",
    startedAt: iso(410),
    failureFamily: null,
    stage: "DIAGNOSING",
    abstained: false,
    diagnosisState: "diagnosed",
    diagnosisSource: "rules",
    diagnosisLabel: "rules",
    signalCount: 1,
    rootCauseSummary: "Cache eviction after config rollout",
    topScore: 0.78,
  },
  {
    id: "INC-2037",
    title: "notifications queue backlog",
    severity: "sev4",
    state: "past",
    agedOut: true,
    service: "notifications",
    namespace: "platform",
    cluster: "prod-us-1",
    startedAt: iso(980),
    failureFamily: null,
    stage: "DIAGNOSING",
    abstained: false,
    diagnosisState: "diagnosed",
    diagnosisSource: "rules",
    diagnosisLabel: "rules",
    signalCount: 1,
    rootCauseSummary: "Consumer scaled to 1 replica by HPA misconfig",
    topScore: 0.69,
  },
  {
    id: "INC-2036",
    title: "auth-service TLS handshake errors",
    severity: "sev2",
    state: "past",
    agedOut: true,
    service: "auth-service",
    namespace: "identity",
    cluster: "prod-us-1",
    startedAt: iso(1600),
    failureFamily: null,
    stage: "DIAGNOSING",
    abstained: false,
    diagnosisState: "diagnosed",
    diagnosisSource: "rules",
    diagnosisLabel: "rules",
    signalCount: 1,
    rootCauseSummary: "Expired intermediate certificate on sidecar",
    topScore: 0.91,
  },
];

const detail: IncidentDetail = {
  ...incidents[0]!,
  fingerprint: "demo:payments-api:oom:0",
  scope: null,
  abstainThreshold: 0.35,
  narrative: null,
  snapshot: null,
  pipeline: [
    { id: "detected", label: "Detected", status: "done", durationMs: null },
    { id: "context", label: "Context building", status: "done", durationMs: null },
    { id: "correlating", label: "Correlating", status: "done", durationMs: null },
    { id: "diagnosing", label: "Diagnosing", status: "done", durationMs: null },
    { id: "approval", label: "Awaiting approval", status: "running", durationMs: null },
    { id: "remediating", label: "Remediating", status: "pending", durationMs: null },
    { id: "verifying", label: "Verifying", status: "pending", durationMs: null },
  ],
  // Simulated like the rest of this file, and shown under the "Demo data" label.
  graph: buildPipelineGraph({
    family: "oom",
    fingerprint: "demo:payments-api:oom:0",
    scope: {
      pod: "payments-api-7d9c",
      node: "ip-10-0-14-46",
      upstream: ["checkout-web"],
      downstream: ["postgres-payments", "card-processor"],
    },
    featureCount: 5,
    enrichmentTicks: 2,
    sources: { metricQueries: 2, pods: 3, hasLogs: true, traces: 1, k8sEvents: 1 },
    correlation: {
      hypotheses: [
        { category: "memory_regression", score: 0.86 },
        { category: "connection_leak", score: 0.71 },
        { category: "upstream_latency", score: 0.12 },
      ],
      version: "demo",
      threshold: 0.35,
      topCategory: "memory_regression",
      topScore: 0.86,
    },
  }),
  timeline: [
    {
      id: "t1",
      at: iso(44),
      kind: "deploy",
      title: "Deploy payments-api v2.14.0 (a91f3e2)",
      severity: "info",
    },
    {
      id: "t2",
      at: iso(39),
      kind: "k8s_event",
      title: "payments-api-7d9c OOMKilled",
      detail: "Container exceeded 1Gi limit",
      severity: "error",
    },
    {
      id: "t3",
      at: iso(38),
      kind: "detection",
      title: "Incident opened by detector",
      detail: "Crash-loop + 5xx correlation",
      severity: "warn",
    },
    {
      id: "t4",
      at: iso(35),
      kind: "log",
      title: 'postgres-0: too many connections for role "payments"',
      severity: "error",
    },
    {
      id: "t5",
      at: iso(33),
      kind: "metric_alert",
      title: "Ingress 5xx rate 34% on POST /api/checkout",
      severity: "error",
    },
    {
      id: "t6",
      at: iso(30),
      kind: "remediation",
      title: "Rollback proposed, awaiting approval",
      severity: "info",
    },
  ],
  evidence: [
    {
      id: "e1",
      source: "k8s_event",
      at: iso(39),
      resource: "pod/payments-api-7d9c",
      excerpt: "Reason: OOMKilled, exitCode 137, restartCount 3",
    },
    {
      id: "e2",
      source: "log",
      at: iso(39),
      resource: "pod/payments-api-7d9c",
      excerpt: "ReconcileJob: loaded 2,413,880 ledger rows into memory",
    },
    {
      id: "e3",
      source: "log",
      at: iso(35),
      resource: "pod/postgres-0",
      excerpt: 'FATAL: too many connections for role "payments" (max 200)',
    },
    {
      id: "e4",
      source: "metric",
      at: iso(33),
      resource: "ingress/checkout",
      excerpt: "http_5xx_ratio=0.342 over 5m (baseline 0.003)",
    },
    {
      id: "e5",
      source: "trace",
      at: iso(32),
      resource: "svc/checkout-web",
      excerpt: "POST /api/checkout → payments-api timeout after 5000ms",
    },
  ],
  hypotheses: [
    {
      id: "h1",
      title: "Memory regression in ReconcileJob introduced by v2.14.0",
      score: 0.86,
      origin: "hybrid",
      evidenceIds: ["e1", "e2"],
      explanation: "OOMKills begin 5 minutes after the deploy and the job logs a full-table load.",
    },
    {
      id: "h2",
      title: "Connection leak from crash-looping pods exhausts Postgres",
      score: 0.71,
      origin: "rules",
      evidenceIds: ["e3"],
    },
    {
      id: "h3",
      title: "Upstream card processor latency",
      score: 0.12,
      origin: "ai",
      evidenceIds: ["e5"],
    },
  ],
  metrics: [
    series("mem", "payments-api memory", "%", 55, 6, 36, 45),
    series("err", "checkout 5xx rate", "%", 1, 0.5, 38, 33),
  ],
  metricsUnavailable: [],
  topology,
  aiExplanation: null,
  // The demo is simulated and says nothing about who diagnosed it, or what the incident memory recalls.
  diagnosis: null,
  seenBefore: null,
  remediations: [
    {
      id: "r1",
      action: "rollback_deployment",
      target: "deployment/payments-api → v2.13.2",
      rationale: "Removes the regressed ReconcileJob; restores last known-good image.",
      command: "kubectl rollout undo deployment/payments-api -n payments --to-revision=41",
      policy: {
        allowed: true,
        reasons: [
          "Action in approved catalogue",
          "Single deployment blast radius",
          "Prior revision healthy for 7d",
        ],
        blastRadius: "deployment",
      },
      approval: "pending",
      execution: "not_started",
      verification: "not_started",
    },
    {
      id: "r2",
      action: "scale_replicas",
      target: "deployment/payments-api → 6",
      rationale: "Spread load while rollback proceeds.",
      command: "kubectl scale deployment/payments-api -n payments --replicas=6",
      policy: {
        allowed: false,
        reasons: ["Would increase Postgres connections during exhaustion"],
        blastRadius: "deployment",
      },
      approval: "pending",
      execution: "not_started",
      verification: "not_started",
    },
  ],
  // The demo's proposals above are Lovable's illustration; the backend's own stage report is not
  // invented for it.
  remediationState: null,
  // No LLM was run beside the demo incident; the demo does not invent one.
  reasoningRun: null,
};

/** The demo incident's recorded events, as the dashboard's activity feed shows them. */
const activity: ActivityEvent[] = [
  {
    id: "a1",
    type: "detected",
    at: iso(38),
    incidentId: "INC-2041",
    label: "Incident detected",
    detail: "OOMKilled · namespace payments",
  },
  {
    id: "a2",
    type: "context_built",
    at: iso(37),
    incidentId: "INC-2041",
    label: "Context built (tick 1)",
  },
  {
    id: "a3",
    type: "correlated",
    at: iso(36),
    incidentId: "INC-2041",
    label: "Correlated (tick 1)",
    detail: "candidate · Memory exhaustion · score 0.66",
  },
  {
    id: "a4",
    type: "correlated",
    at: iso(33),
    incidentId: "INC-2041",
    label: "Correlated (tick 2)",
    detail: "candidate · Memory exhaustion · score 0.86",
  },
];

export const fixtures = {
  overview: (): DashboardSnapshot => ({
    activeIncidents: incidents.filter((i) => i.state === "active").length,
    pastIncidents: incidents.filter((i) => i.state === "past").length,
    activeWindowMinutes: 30,
    recentIncidents: incidents.slice(0, 5),
    activity,
    telemetry: DEMO_TELEMETRY,
    database: null,
  }),
  incidents: () => incidents,
  incident: (id: string): IncidentDetail | undefined => {
    if (id === detail.id) return detail;
    const s = incidents.find((i) => i.id === id);
    return s ? { ...detail, ...s, aiExplanation: null } : undefined;
  },
  infrastructure: (): TelemetrySnapshot => DEMO_TELEMETRY,
};
