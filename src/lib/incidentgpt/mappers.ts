/**
 * Maps the IncidentGPT backend's /api/v1 responses (schemas.ts -- authoritative) to
 * the UI view models (contracts.ts).
 *
 * Pure functions, no I/O, so every rule here is unit-tested against the recorded
 * real responses (mappers.test.ts). The rules:
 *
 * - Carry through what the backend says, under its meaning. "active" / "past" stay
 *   "active" / "past": an incident is never called "resolved" here, because nothing
 *   in the pipeline verifies a fix.
 * - Anything the backend does not provide -- severity, cluster, metrics, topology,
 *   remediation proposals, health, MTTR -- is `null`. Nothing is estimated, derived
 *   from something unrelated, or filled with a plausible default.
 * - A value built here (a title, a timeline line) is assembled only from real fields
 *   of the same record.
 *
 * Safe to import in the browser: no secrets, no server code.
 */
import type {
  ActivityEvent,
  DashboardSnapshot,
  InfraTopologyNode,
  NetworkSeries,
  ResourceSeries,
  TelemetrySnapshot,
  Evidence,
  Hypothesis,
  IncidentDetail,
  Health,
  IncidentNarrative,
  IncidentScope,
  IncidentSummary,
  MetricSeries,
  PipelineStage,
  TopologyGraph,
  RemediationStageView,
  TimelineEvent,
} from "./contracts";
import { diagnosisViewOf, seenBeforeViewOf } from "./diagnosis";
import { formatValue, humanize } from "./format";
import { buildPipelineGraph, graphSourceOf } from "./pipeline-graph";
import { reasoningRunViewOf } from "./reasoning-run";
import type {
  Infrastructure as ApiInfrastructure,
  ResourceMetrics as ApiResourceMetrics,
  IncidentDetail as ApiIncidentDetail,
  IncidentEventList as ApiEventList,
  IncidentList as ApiIncidentList,
  IncidentMetrics as ApiIncidentMetrics,
  IncidentSummary as ApiIncidentSummary,
  ServiceStatus,
} from "./schemas";

export { humanize };

// The backend's fingerprint is "namespace:workload:failure_family:time_bucket"
// (triage.py documents it and derives failure_family from the same split).
function namespaceFromFingerprint(fingerprint: string): string | null {
  const parts = fingerprint.split(":");
  return parts.length === 4 && parts[0] ? parts[0] : null;
}

export function toIncidentSummary(api: ApiIncidentSummary): IncidentSummary {
  const family = api.failure_family ? humanize(api.failure_family) : "Unclassified incident";
  // `top_category` and `abstained` are the RULES' conclusion either way. The diagnosis (ADR-010) is the AI's
  // when it decided. A backend that predates it says nothing about the diagnosis, and what it meant was the
  // rules': derived here from the rules' own fields, so an old backend reads exactly as it always did.
  const reported = api.diagnosis_state != null;
  const diagnosisState =
    api.diagnosis_state ??
    (api.abstained ? "abstained" : api.top_category ? "diagnosed" : "pending");
  const diagnosisCategory = reported ? (api.diagnosis_category ?? null) : api.top_category;
  return {
    id: api.incident_id,
    title: api.workload ? `${family} — ${api.workload}` : family,
    state: api.state,
    agedOut: api.aged_out,
    severity: null, // the backend has no severity
    service: api.workload,
    namespace: namespaceFromFingerprint(api.fingerprint),
    cluster: null, // the incident list does not say which cluster
    startedAt: api.first_seen,
    failureFamily: api.failure_family,
    stage: api.pipeline_stage,
    abstained: api.abstained,
    rootCauseSummary: diagnosisCategory ? humanize(diagnosisCategory) : null,
    diagnosisState,
    diagnosisSource: api.diagnosis_source ?? "rules",
    diagnosisLabel: api.diagnosis_label ?? "rules",
    topScore: api.top_score,
    signalCount: api.signal_count,
  };
}

// The pipeline's stages in the order it reaches them (triage.PIPELINE_STAGES).
const STAGES = [
  "DETECTED",
  "CONTEXT BUILDING",
  "CORRELATING",
  "DIAGNOSING",
  "AWAITING APPROVAL",
  "REMEDIATING",
  "VERIFYING",
] as const;
type StageName = (typeof STAGES)[number];
const stageId = (name: string) => name.toLowerCase().replace(/\s+/g, "-");
const stageLabel = (name: string) => humanize(name.toLowerCase());

// A terminal stage is a particular stage that ended badly.
const FAILED_AT: Record<string, StageName> = {
  "REMEDIATION REJECTED": "AWAITING APPROVAL",
  "REMEDIATION FAILED": "REMEDIATING",
  "VERIFICATION FAILED": "VERIFYING",
};

/**
 * Where the incident has reached in the backend's pipeline. The stage it is at is
 * "running" only while the incident is active; once it is past, that stage is simply
 * where it got to ("done"), not something still in progress.
 */
export function toPipeline(stage: string, state: "active" | "past"): PipelineStage[] {
  const failedAt = FAILED_AT[stage];
  const verified = stage === "VERIFIED";
  const reached = STAGES.indexOf((failedAt ?? stage) as StageName);
  return STAGES.map((name, index) => {
    let status: PipelineStage["status"];
    if (verified) status = "done";
    else if (reached === -1)
      status = "pending"; // a stage this UI does not know: claim nothing
    else if (index < reached) status = "done";
    else if (index === reached)
      status = failedAt ? "failed" : state === "active" ? "running" : "done";
    else status = "pending";
    return { id: stageId(name), label: stageLabel(name), status, durationMs: null };
  });
}

type Json = Record<string, unknown>;
const asObject = (value: unknown): Json | null =>
  value && typeof value === "object" && !Array.isArray(value) ? (value as Json) : null;
const asString = (value: unknown): string | null => (typeof value === "string" ? value : null);
const asNumber = (value: unknown): number | null => (typeof value === "number" ? value : null);

function describeEvent(eventType: string, payload: unknown): { title: string; detail?: string } {
  const body = asObject(payload);
  switch (eventType) {
    case "detected": {
      const raw = asObject(asObject(body?.raw)?.raw);
      const reason = asString(raw?.reason);
      const namespace = asString(raw?.namespace);
      return {
        title: "Incident detected",
        detail:
          [reason, namespace && `namespace ${namespace}`].filter(Boolean).join(" · ") || undefined,
      };
    }
    case "context_built": {
      const tick = asNumber(body?.tick);
      const window = asObject(body?.window);
      const start = asString(window?.start);
      const end = asString(window?.end);
      return {
        title: tick === null ? "Context built" : `Context built (tick ${tick})`,
        detail:
          start && end ? `window ${start.slice(11, 19)} → ${end.slice(11, 19)} UTC` : undefined,
      };
    }
    case "correlated": {
      const tick = asNumber(body?.tick);
      const category = asString(body?.top_category);
      const score = asNumber(body?.top_score);
      const decision = asString(body?.decision);
      return {
        title: tick === null ? "Correlated" : `Correlated (tick ${tick})`,
        detail:
          [decision, category && humanize(category), score !== null && `score ${score.toFixed(2)}`]
            .filter(Boolean)
            .join(" · ") || undefined,
      };
    }
    case "evidence_snapshot_frozen": {
      const hash = asString(body?.snapshot_hash);
      return {
        title: "Evidence snapshot frozen",
        detail: hash ? `sha256 ${hash.slice(0, 12)}…` : undefined,
      };
    }
    // One AI reasoning run. The stored event keeps its original name, reasoning_shadow, from before
    // shadow mode was removed: renaming it would rewrite history.
    case "reasoning_shadow": {
      const result = asObject(body?.result);
      const picked = asString(result?.selected_hypothesis);
      const abstained = asString(result?.decision) === "abstain";
      return {
        title: "AI reasoning run",
        detail: abstained ? "abstained" : picked ? humanize(picked) : "no cause named",
      };
    }
    case "reasoning_shadow_failed": {
      const error = asString(body?.error);
      return {
        title: "AI reasoning run failed",
        detail: error ? error.slice(0, 160) : undefined,
      };
    }
    // The AI's diagnosis (ADR-010): the stored record, appended when the worker decided.
    case "diagnosed": {
      const status = asString(body?.status);
      const category = asString(body?.category);
      const proposed = asString(body?.proposed_cause);
      const who = [asString(body?.provider), asString(body?.model)].filter(Boolean).join(":");
      const named =
        status === "abstained"
          ? "abstained"
          : status === "proposed" && proposed
            ? `proposed ${humanize(proposed)}`
            : category
              ? humanize(category)
              : "no cause named";
      return { title: "AI diagnosis", detail: [named, who].filter(Boolean).join(" · ") };
    }
    // The AI did not decide, and the rules' conclusion stands (the record says why).
    case "diagnosis_fallback": {
      const reason = asString(body?.fallback_reason);
      return {
        title: "Rules diagnosis (AI did not decide)",
        detail: reason ? humanize(reason) : undefined,
      };
    }
    default:
      return { title: humanize(eventType) };
  }
}

export function toTimeline(events: ApiEventList): TimelineEvent[] {
  return events.items.map((event) => ({
    id: String(event.event_id),
    at: event.occurred_at,
    kind: event.event_type === "detected" ? "detection" : "note",
    ...describeEvent(event.event_type, event.payload),
  }));
}

function toEvidence(api: ApiIncidentDetail): Evidence[] {
  const items = api.evidence.map((feature): Evidence => ({
    id: feature.feature,
    source: "derived",
    at: null,
    resource: feature.evidence_refs.length > 0 ? feature.evidence_refs.join(", ") : null,
    excerpt:
      `${feature.feature}: ${formatValue(feature.value)}` +
      (feature.detail ? ` · ${JSON.stringify(feature.detail)}` : ""),
  }));
  // Features that cite sources first; the rest (mostly "0, nothing observed") after.
  return [...items].sort((a, b) => Number(b.resource !== null) - Number(a.resource !== null));
}

function toHypotheses(api: ApiIncidentDetail): Hypothesis[] {
  const hypotheses = api.correlation?.hypotheses ?? [];
  return hypotheses.map((hypothesis) => {
    const cited = new Set(hypothesis.supporting_evidence_refs);
    return {
      id: hypothesis.category,
      title: humanize(hypothesis.category),
      score: hypothesis.hypothesis_score,
      origin: "rules",
      explanation:
        hypothesis.signals.length > 0
          ? "Signals: " +
            hypothesis.signals
              .map((s) => `${s.name} ×${s.activation.toFixed(2)} → +${s.contribution.toFixed(2)}`)
              .join(" · ")
          : "No signals fired for this category.",
      evidenceIds: api.evidence
        .filter((feature) => feature.evidence_refs.some((ref) => cited.has(ref)))
        .map((feature) => feature.feature),
    };
  });
}

function toScope(api: ApiIncidentDetail): IncidentScope | null {
  const scope = api.scope;
  if (!scope) return null;
  return {
    pod: scope.pod ?? null,
    node: scope.node ?? null,
    namespace: scope.namespace ?? null,
    deployment: scope.deployment ?? null,
    upstreamServices: scope.upstream_services,
    downstreamServices: scope.downstream_services,
  };
}

function toNarrative(api: ApiIncidentDetail): IncidentNarrative {
  const { narrative } = api;
  return {
    headline: narrative.headline,
    findings: narrative.findings,
    verdictSummary: narrative.verdict.summary,
    nextStep: narrative.verdict.next_step,
    contradictions: narrative.contradictions,
  };
}

const REMEDIATION_STAGES = [
  ["plan", "Plan"],
  ["policy", "Policy check"],
  ["approval", "Human approval"],
  ["execution", "Execution"],
  ["verification", "Verification"],
] as const;

/** What the backend console planned, allowed, approved, executed and verified; null if it did not say. */
function toRemediationState(
  remediation: ApiIncidentDetail["remediation"],
): RemediationStageView[] | null {
  if (!remediation) return null;
  return REMEDIATION_STAGES.map(([key, label]) => ({
    label,
    status: remediation[key].status,
    lines: remediation[key].lines,
  }));
}

/**
 * The incident's own series, point for point as Prometheus gave them. Nothing is filled in: a series with
 * fewer points than its neighbours keeps the points it has.
 */
export function toMetricSeries(api: ApiIncidentMetrics): MetricSeries[] {
  return api.series.map((series) => ({
    key: series.name,
    label: series.label,
    unit: series.unit,
    points: series.points.map((point) => ({ t: point.t, v: point.value })),
  }));
}

const INFRA_HEALTH: Record<"healthy" | "degraded" | "critical" | "unknown", Health> = {
  healthy: "healthy",
  degraded: "degraded",
  critical: "down",
  unknown: "unknown",
};

/**
 * The incident's service with the services the backend resolved around it. The backend's upstream services
 * call this one (the edge points from them to it) and its downstream services are called by it. A service's
 * health is the infrastructure view's for the workload of that name, and "unknown" where that view did not say
 * (or was not loaded): nothing is assumed healthy. `null` when the incident has no service to draw yet.
 */
export function toIncidentTopology(
  scope: IncidentScope | null,
  infrastructure: ApiInfrastructure | null,
): TopologyGraph | null {
  const center = scope?.deployment ?? scope?.pod ?? null;
  if (!scope || !center) return null;
  const status = new Map(
    (infrastructure?.topology?.nodes ?? [])
      .filter((node) => node.kind === "workload")
      .map((node) => [node.name, node.status] as const),
  );
  const names = [...new Set([center, ...scope.upstreamServices, ...scope.downstreamServices])];
  const edges = [
    ...scope.upstreamServices
      .filter((name) => name !== center)
      .map((name) => ({ from: name, to: center })),
    ...scope.downstreamServices
      .filter((name) => name !== center)
      .map((name) => ({ from: center, to: name })),
  ];
  return {
    nodes: names.map((name) => ({
      id: name,
      label: name,
      kind: "service" as const,
      health: INFRA_HEALTH[status.get(name) ?? "unknown"],
    })),
    edges,
  };
}

/**
 * One incident in full. `events` is the timeline, fetched separately: pass `null`
 * if it could not be loaded, and the rest of the incident still shows. `extras` are
 * the other things the page reads for it: its own metrics, and the infrastructure
 * view its services' health comes from. Each is optional and, when missing, claims nothing.
 */
export function toIncidentDetail(
  api: ApiIncidentDetail,
  events: ApiEventList | null,
  extras: { metrics?: ApiIncidentMetrics | null; infrastructure?: ApiInfrastructure | null } = {},
): IncidentDetail {
  const summary = toIncidentSummary(api.summary);
  const scope = toScope(api);
  const diagnosis = diagnosisViewOf(api.effective_diagnosis);
  return {
    ...summary,
    namespace: scope?.namespace ?? summary.namespace,
    service: summary.service ?? scope?.deployment ?? null,
    fingerprint: api.summary.fingerprint,
    scope,
    pipeline: toPipeline(api.summary.pipeline_stage, api.summary.state),
    graph: buildPipelineGraph(graphSourceOf(api)),
    timeline: events ? toTimeline(events) : null,
    evidence: toEvidence(api),
    hypotheses: toHypotheses(api),
    abstainThreshold: api.correlation?.abstain_threshold ?? null,
    narrative: toNarrative(api),
    snapshot: api.snapshot
      ? { id: api.snapshot.evidence_snapshot_id, hash: api.snapshot.snapshot_hash }
      : null,
    metrics: extras.metrics ? toMetricSeries(extras.metrics) : null,
    metricsUnavailable: extras.metrics?.unavailable ?? [],
    topology: toIncidentTopology(scope, extras.infrastructure ?? null),
    // The AI's own rationale, and only when the AI made the diagnosis: a fallback's is the rules', and a
    // run that was not used is not shown as one. The raw stored record (`api.diagnosis`) is not display text.
    aiExplanation: diagnosis?.source === "ai" ? diagnosis.explanation : null,
    diagnosis,
    seenBefore: seenBeforeViewOf(api.seen_before),
    remediations: null, // the backend provides no proposal cards (no command, no blast radius)
    remediationState: toRemediationState(api.remediation),
    reasoningRun: reasoningRunViewOf(
      api.reasoning_run ?? api.shadow,
      api.correlation?.top_category ?? null,
    ),
  };
}

export function toIncidentSummaries(list: ApiIncidentList): IncidentSummary[] {
  return list.items.map(toIncidentSummary);
}

/**
 * The pipeline activity feed: the recorded events of one real incident, newest last as the
 * backend recorded them. Uses the same event reading as the investigation timeline.
 */
export function toActivity(incidentId: string, events: ApiEventList): ActivityEvent[] {
  return events.items.map((event) => ({
    id: `${incidentId}:${event.event_id}`,
    type: event.event_type,
    at: event.occurred_at,
    incidentId,
    ...labelOf(describeEvent(event.event_type, event.payload)),
  }));
}
const labelOf = ({ title, detail }: { title: string; detail?: string }) => ({
  label: title,
  detail,
});

/**
 * The operations dashboard. `activity` is the most recent active incident's own events
 * (`null` if there is none or they could not be loaded). Everything the backend does not
 * provide -- telemetry, cluster and service health -- is `telemetry: null`.
 */
export function toDashboard(
  list: ApiIncidentList,
  status: ServiceStatus | null,
  activity: ActivityEvent[] | null,
  telemetry: TelemetrySnapshot | null = null,
): DashboardSnapshot {
  return {
    activeIncidents: list.counts.active,
    pastIncidents: list.counts.past,
    activeWindowMinutes: list.active_window_minutes,
    recentIncidents: list.items.slice(0, 5).map(toIncidentSummary),
    activity,
    telemetry,
    database: status?.database ?? null,
  };
}

// --- infrastructure and resource metrics ----------------------------------------------------

type ApiNodeSeries = NonNullable<ApiResourceMetrics["cpu"]>;

/** One chart's data: a cluster line (the plain average of the node values at each time) plus per node. */
function toResourceSeries(series: ApiNodeSeries, pressure: string[]): ResourceSeries {
  return {
    nodes: series.nodes,
    pressure,
    byNode: series.points.map((point) => ({ t: point.t, ...point.values })),
    cluster: series.points.map((point) => {
      const values = Object.values(point.values);
      const mean = values.reduce((sum, value) => sum + value, 0) / values.length;
      return { t: point.t, cluster: Math.round(mean * 10) / 10 };
    }),
  };
}

const TOPOLOGY_KIND: Record<"node" | "workload", InfraTopologyNode["kind"]> = {
  node: "node",
  workload: "service",
};

/**
 * Cluster telemetry for the dashboard and infrastructure pages, from the backend's two
 * Prometheus-backed endpoints. Either may be missing (its call failed) and each part of either
 * may be null (the backend could not read it): a missing part stays null, so its panel says
 * "unavailable". `null` overall when there is nothing at all, so no empty panels pretend to be data.
 */
export function toTelemetry(
  infrastructure: ApiInfrastructure | null,
  metrics: ApiResourceMetrics | null,
): TelemetrySnapshot | null {
  const pressure = (infrastructure?.nodes ?? [])
    .filter((n) => n.pressure.length > 0)
    .map((n) => n.name);
  const cpu = metrics?.cpu ? toResourceSeries(metrics.cpu, pressure) : null;
  const memory = metrics?.memory ? toResourceSeries(metrics.memory, pressure) : null;
  const network: NetworkSeries | null = metrics?.network
    ? {
        points: metrics.network.map((p) => ({
          t: p.t,
          rx: p.rx_mb_s,
          tx: p.tx_mb_s,
          errors: p.errors_per_s,
        })),
      }
    : null;
  const kube = infrastructure?.kube
    ? {
        pods: infrastructure.kube.pods,
        nodes: {
          ready: infrastructure.kube.nodes.ready,
          notReady: infrastructure.kube.nodes.not_ready,
        },
        deployments: infrastructure.kube.deployments,
        // The backend has no per-service health: left out rather than guessed.
      }
    : null;
  const topology = infrastructure?.topology
    ? {
        nodes: infrastructure.topology.nodes.map((node) => ({
          id: node.id,
          kind: TOPOLOGY_KIND[node.kind],
          name: node.name,
          status: node.status,
        })),
        edges: infrastructure.topology.edges.map((edge) => ({
          from: edge.source,
          to: edge.target,
        })),
      }
    : null;
  // Kubernetes does not report its own name; it comes from configuration, so a cluster is only
  // listed when the backend was told one, and it is "up" only if some node is ready.
  const clusters =
    infrastructure?.cluster_name && infrastructure.nodes
      ? [
          {
            name: infrastructure.cluster_name,
            available: infrastructure.nodes.some((n) => n.ready),
          },
        ]
      : [];

  if (!cpu && !memory && !network && !kube && !topology) return null;
  return {
    asOf: infrastructure?.as_of ?? metrics?.as_of ?? new Date(0).toISOString(),
    namespace: infrastructure?.namespace ?? null,
    clusters,
    cpu,
    memory,
    network,
    kube,
    topology,
  };
}
