/**
 * The investigation graph: the backend's whole incident pipeline drawn as nodes and edges, each
 * node showing what really happened to this one incident. It is the console's "investigation
 * workspace" (backend repo, pipeline.py) rebuilt from what /api/v1 returns for an incident.
 *
 * Rules, because a diagram is skimmed and a lie in one is harder to catch than one in a sentence:
 *
 * - A node says only what a real field of the incident says. No count, score or timing is
 *   made up, and a stage that cannot be seen is "unavailable", not "pending".
 * - Retrieval (RAG) and the LLM are unavailable unless the backend ran them. When the AI made the
 *   diagnosis (ADR-010) the two cards say they feed the diagnosis and the wire out of the LLM lights.
 *   When a run exists but its answer was not used (a fallback to the rules, or an AI still reasoning)
 *   the cards say so and that wire stays dark: the diagnosis is the rules'. The diagnosis node
 *   follows the backend's own lines (pipeline._diagnosis_node), with categories humanized.
 * - The five remediation stages (plan, policy check, approval, execution, verification) show what
 *   the backend console computed and recorded, read-only: pending until a person and the cluster
 *   actually acted. A backend that does not report them leaves them unavailable instead.
 *   Nothing here can approve or run anything.
 *
 * Pure and browser-safe: no I/O, no secrets.
 */
import type {
  DiagnosisView,
  GraphGroup,
  GraphNode,
  GraphStatus,
  PipelineGraph,
  ReasoningRunView,
} from "./contracts";
import { diagnosisViewOf } from "./diagnosis";
import { humanize } from "./format";
import type { IncidentDetail as ApiIncidentDetail } from "./schemas";
import { reasoningRunViewOf } from "./reasoning-run";

/** What the graph needs from an incident, independent of where it came from (live API or demo). */
export interface GraphSource {
  /** The backend's failure family, e.g. "memory_exhaustion"; null if it has none. */
  family: string | null;
  fingerprint: string;
  scope: {
    pod: string | null;
    node: string | null;
    upstream: string[];
    downstream: string[];
  } | null;
  /** How many features the context builder extracted; null/0 = no context yet. */
  featureCount: number | null;
  enrichmentTicks: number;
  /** What each telemetry source returned. null = the evidence pointers were not recorded. */
  sources: {
    metricQueries: number;
    pods: number;
    hasLogs: boolean;
    traces: number;
    k8sEvents: number;
  } | null;
  correlation: {
    /** Highest first, as the backend ranks them. */
    hypotheses: { category: string; score: number }[];
    version: string | null;
    threshold: number | null;
    topCategory: string | null;
    topScore: number | null;
  } | null;
  /**
   * What the backend recorded about acting on the incident. Omitted or null = the backend did
   * not say (an older one, or the demo incident), which the graph shows as unavailable.
   */
  remediation?: {
    plan: RemediationStage;
    policy: RemediationStage;
    approval: RemediationStage;
    execution: RemediationStage;
    verification: RemediationStage;
  } | null;
  /**
   * The AI reasoning run recorded for the incident. Omitted or null = none was recorded, which the
   * graph explains (retrieval and the LLM: no run).
   */
  reasoningRun?: ReasoningRunView | null;
  /**
   * What the diagnosis is and who made it (ADR-010). Omitted or null = the backend did not say (an
   * older one): the diagnosis node is then the rules' own, derived from the correlation.
   */
  diagnosis?: DiagnosisView | null;
}

export type RemediationStage = {
  status: "pending" | "complete" | "abstained" | "denied" | "rejected" | "failed";
  lines: string[];
};

// Column and row on the canvas, same layout as the console's workspace.
const STAGES: readonly {
  id: string;
  title: string;
  group: GraphGroup;
  column: number;
  row: number;
}[] = [
  { id: "alert_trigger", title: "Alert Trigger", group: "detect", column: 0, row: 2 },
  { id: "incident_scope", title: "Incident Scope", group: "detect", column: 1, row: 2 },
  { id: "metrics", title: "Metrics", group: "telemetry", column: 2, row: 0 },
  { id: "logs", title: "Logs", group: "telemetry", column: 2, row: 1 },
  { id: "traces", title: "Traces", group: "telemetry", column: 2, row: 2 },
  { id: "k8s_events", title: "K8s Events", group: "telemetry", column: 2, row: 3 },
  { id: "deploy_history", title: "Deployment History", group: "telemetry", column: 2, row: 4 },
  { id: "context_builder", title: "Context Builder", group: "context", column: 3, row: 2 },
  { id: "correlation", title: "Correlation Engine", group: "correlate", column: 4, row: 2 },
  { id: "hypotheses", title: "Hypotheses", group: "correlate", column: 5, row: 2 },
  { id: "rag", title: "RAG Retrieval", group: "reason", column: 6, row: 1 },
  { id: "llm_reasoning", title: "LLM Reasoning", group: "reason", column: 7, row: 2 },
  { id: "diagnosis", title: "Diagnosis Output", group: "reason", column: 8, row: 2 },
  { id: "remediation_plan", title: "Remediation Plan", group: "remediate", column: 9, row: 2 },
  { id: "policy_check", title: "Policy Check", group: "remediate", column: 10, row: 2 },
  { id: "approval", title: "Human Approval", group: "remediate", column: 11, row: 2 },
  { id: "execute", title: "Execute", group: "remediate", column: 12, row: 2 },
  { id: "verify", title: "Verify", group: "remediate", column: 13, row: 2 },
];

const TELEMETRY = ["metrics", "logs", "traces", "k8s_events", "deploy_history"] as const;

const EDGES: readonly (readonly [string, string])[] = [
  ["alert_trigger", "incident_scope"],
  ...TELEMETRY.map((id) => ["incident_scope", id] as const),
  ...TELEMETRY.map((id) => [id, "context_builder"] as const),
  ["context_builder", "correlation"],
  ["correlation", "hypotheses"],
  ["hypotheses", "rag"],
  ["hypotheses", "llm_reasoning"],
  ["rag", "llm_reasoning"],
  ["llm_reasoning", "diagnosis"],
  ["diagnosis", "remediation_plan"],
  ["remediation_plan", "policy_check"],
  ["policy_check", "approval"],
  ["approval", "execute"],
  ["execute", "verify"],
];

/**
 * What retrieval and the LLM say when the AI is not in charge of the diagnosis: a backend that does not
 * report who made it (it predates ADR-010), or rules mode. There they really are built and not wired into
 * the live pipeline. When the AI is in charge both are wired and, with no run recorded, merely did not run
 * for this incident (see `noRunNodes`).
 */
const NOT_WIRED: Record<string, string> = {
  rag: "retrieval built, not wired into the live pipeline",
  llm_reasoning: "LLM reasoning not enabled - no confidence computed",
};

/** Why no AI run is recorded for an incident, in the backend's own reasons (`fallback_reason`). */
const AI_DID_NOT_RUN: Record<NonNullable<DiagnosisView["fallbackReason"]>, string> = {
  not_run: "the AI did not run for this incident",
  timeout: "the AI did not answer in time",
  ai_failed: "the AI call failed",
  ungrounded: "the AI's answer was not used",
};

const NOT_EXPOSED = "not reported by this backend";
/** Graph node id for each remediation stage the backend reports. */
const REMEDIATION = {
  remediation_plan: "plan",
  policy_check: "policy",
  approval: "approval",
  execute: "execution",
  verify: "verification",
} as const;

type Detail = { status: GraphStatus; lines: string[]; notUsed?: boolean };

const NOT_USED_NOTE = "answer not used as the diagnosis";
const FEEDS_NOTE = "feeds the diagnosis";
const NOT_IN_CATALOG = "not in the remediation catalog";

/**
 * Retrieval and the LLM as the run shows them. Every line comes from a field of the run. Beside the
 * pipeline they are shadow; when the AI made the diagnosis (`feeds`) they are part of it.
 */
function reasoningNodes(run: ReasoningRunView, feeds: boolean): Record<string, Detail> {
  const note = feeds ? FEEDS_NOTE : NOT_USED_NOTE;
  const { retrieval } = run;
  let rag: Detail;
  if (retrieval?.error) {
    rag = { status: "failed", lines: ["retrieval failed", note] };
  } else if (retrieval?.enabled) {
    rag = {
      status: retrieval.chunks > 0 ? "complete" : "empty",
      lines: [
        `${retrieval.chunks} runbook chunks`,
        `knowledge ${retrieval.knowledgeVersions.join(", ") || "unversioned"}`,
        note,
      ],
    };
  } else {
    rag = { status: "unavailable", lines: ["no runbook corpus was loaded", note] };
  }

  const who = `${run.provider ?? "?"}:${run.model ?? "?"}`;
  let llm: Detail;
  if (run.decision === "abstain") {
    llm = { status: "abstained", lines: ["abstained", who, note] };
  } else {
    const score = run.confidence === null ? "" : ` (${run.confidence.toFixed(2)})`;
    const grounding =
      run.grounded === null
        ? "grounding not reported"
        : run.grounded
          ? "citations grounded"
          : "grounding check failed";
    llm = {
      status: "complete",
      lines: [
        `selected ${run.selectedHypothesis ? humanize(run.selectedHypothesis) : "-"}${score}`,
        grounding,
        who,
        note,
      ],
    };
  }
  if (feeds) return { rag, llm_reasoning: llm };
  return { rag: { ...rag, notUsed: true }, llm_reasoning: { ...llm, notUsed: true } };
}

/**
 * Retrieval and the LLM when no run of them was recorded for this incident. When the AI is in charge of the
 * diagnosis (ADR-010) the backend also says why there is no run: it is still working (its own label, as is),
 * or the reason it fell back (it did not run, did not answer in time, or failed). In rules mode, and for a
 * backend that does not say who made the diagnosis, the AI really is not enabled, so the old "not wired"
 * text is true and stays. Mirrors the backend's `diagnosis.no_run`. Every line is a reason the backend gave,
 * never a guess.
 */
function noRunNodes(diagnosis: DiagnosisView | null | undefined): Record<string, Detail> {
  const both = (status: GraphStatus, line: string): Record<string, Detail> => ({
    rag: { status, lines: [line] },
    llm_reasoning: { status, lines: [line] },
  });
  if (diagnosis?.fallbackReason) {
    return both("unavailable", AI_DID_NOT_RUN[diagnosis.fallbackReason]);
  }
  // Rules mode is pending too (no correlation yet) but its label is just "rules": only the AI's own labels
  // ("gathering evidence", "the AI is reasoning") say what the stages are waiting for.
  if (diagnosis?.state === "pending" && diagnosis.label !== "rules") {
    return both("pending", diagnosis.label);
  }
  return Object.fromEntries(
    Object.entries(NOT_WIRED).map(([id, reason]) => [
      id,
      { status: "unavailable", lines: [reason] } satisfies Detail,
    ]),
  );
}

/**
 * The Diagnosis Output node when the backend says who made the diagnosis. The backend's own lines
 * (pipeline._diagnosis_node, pinned by its tests), with the category humanized as everywhere in this
 * UI. An abstention is its own outcome: neither a failed diagnosis nor the top-ranked guess.
 */
function diagnosisNode(d: DiagnosisView, correlation: GraphSource["correlation"]): Detail {
  const score = (correlation?.topScore ?? 0).toFixed(4);
  const label = d.label === "rules" ? [] : [d.label];
  if (d.state === "pending") {
    return d.source === "rules"
      ? { status: "pending", lines: ["no conclusion yet", ...label] }
      : { status: "pending", lines: [d.label] };
  }
  if (d.source === "rules") {
    if (d.state === "diagnosed") {
      return {
        status: "complete",
        lines: [
          d.category ? humanize(d.category) : "-",
          `score ${score}`,
          ...(label.length > 0 ? label : ["rules only - no LLM involved"]),
        ],
      };
    }
    return {
      status: "abstained",
      lines: ["abstained - evidence below threshold", `top score ${score}`, ...label],
    };
  }
  const who = d.model ?? "unknown model";
  if (d.state === "diagnosed") {
    const confidence =
      d.confidence === null ? "confidence not reported" : `confidence ${d.confidence.toFixed(2)}`;
    return {
      status: "complete",
      lines: [d.category ? humanize(d.category) : "-", confidence, `${d.label} - ${who}`],
    };
  }
  if (d.state === "proposed") {
    return {
      status: "complete",
      lines: [`proposed: ${d.proposedCause ?? "-"}`, NOT_IN_CATALOG, d.label],
    };
  }
  return { status: "abstained", lines: [d.label, who] };
}

/** A stage that actually ran and produced an outcome (a refusal, a rejection or a failure is an
 * outcome). Not pending, not empty, not unavailable. */
export const REACHED: readonly GraphStatus[] = [
  "complete",
  "abstained",
  "denied",
  "rejected",
  "failed",
];

/** `empty` rather than `complete` for a source that returned nothing: "complete" beside a zero
 * would read as "nothing was wrong there", which is a different claim. */
const countStatus = (count: number): GraphStatus => (count > 0 ? "complete" : "empty");

function telemetryNodes(source: GraphSource): Record<string, Detail> {
  const { sources, featureCount } = source;
  if (!sources || !featureCount) {
    return Object.fromEntries(
      TELEMETRY.map((id) => [id, { status: "pending", lines: ["waiting for context build"] }]),
    );
  }
  return {
    metrics: {
      status: countStatus(sources.metricQueries),
      lines: [`${sources.metricQueries} Prometheus queries`, `${sources.pods} pods in scope`],
    },
    logs: {
      status: sources.hasLogs ? "complete" : "empty",
      lines: [
        sources.hasLogs ? "Loki range query" : "no log query recorded",
        `${sources.pods} pods in scope`,
      ],
    },
    traces: {
      status: countStatus(sources.traces),
      lines: [`${sources.traces} traces sampled`, "baseline + incident halves"],
    },
    k8s_events: {
      status: countStatus(sources.k8sEvents),
      lines: [`${sources.k8sEvents} resource rows`, "pod status + warnings"],
    },
    deploy_history: {
      status: countStatus(sources.k8sEvents),
      lines: ["Deployment + ReplicaSet rows", "incl. pre-window baseline"],
    },
  };
}

/**
 * Did evidence flow along a wire? Only if its source produced something and its target ran. The
 * one exception is a stage whose answer was not used: the AI's run did not become the diagnosis, so
 * nothing it produced went into a stage that is not itself not used (it would show the LLM feeding
 * the diagnosis).
 */
export const wireIsLive = (
  from: Pick<GraphNode, "status" | "notUsed">,
  to: Pick<GraphNode, "status" | "notUsed">,
): boolean => {
  if (from.notUsed && !to.notUsed) return false;
  return REACHED.includes(from.status) && (REACHED.includes(to.status) || to.status === "empty");
};

/** Nodes and edges for one incident, each carrying its real state. */
export function buildPipelineGraph(source: GraphSource): PipelineGraph {
  const { scope, correlation, featureCount } = source;
  const hasContext = (featureCount ?? 0) > 0;
  const hypotheses = correlation?.hypotheses ?? [];
  const top = correlation?.topCategory ?? null;

  const detail: Record<string, Detail> = {
    alert_trigger: {
      status: "complete",
      lines: [source.family ?? "unknown", source.fingerprint],
    },
    incident_scope: scope
      ? {
          status: "complete",
          lines: [
            `pod ${scope.pod ?? "-"}`,
            `node ${scope.node ?? "-"}`,
            `upstream: ${scope.upstream.join(", ") || "none"}`,
            `downstream: ${scope.downstream.join(", ") || "none"}`,
          ],
        }
      : { status: "pending", lines: ["not yet resolved"] },
    context_builder: hasContext
      ? {
          status: "complete",
          lines: [
            `${featureCount} features extracted`,
            `${source.enrichmentTicks} enrichment ticks`,
          ],
        }
      : { status: "pending", lines: ["waiting for telemetry"] },
    correlation: correlation
      ? {
          status: "complete",
          lines: [
            `${hypotheses.length} categories scored`,
            `pipeline v${correlation.version ?? "-"}`,
            `threshold ${correlation.threshold ?? "-"}`,
          ],
        }
      : { status: "pending", lines: ["waiting for evidence"] },
    hypotheses:
      hypotheses.length > 0
        ? {
            status: "complete",
            lines: hypotheses
              .slice(0, 4)
              .map((h) => `${humanize(h.category)} ${h.score.toFixed(2)}`),
          }
        : { status: "pending", lines: ["nothing ranked yet"] },
    ...telemetryNodes(source),
  };

  if (source.diagnosis) {
    detail.diagnosis = diagnosisNode(source.diagnosis, correlation);
  } else if (!correlation) {
    detail.diagnosis = { status: "pending", lines: ["no conclusion yet"] };
  } else if (top) {
    detail.diagnosis = {
      status: "complete",
      lines: [
        humanize(top),
        `score ${(correlation.topScore ?? 0).toFixed(4)}`,
        "rules only - no LLM involved",
      ],
    };
  } else {
    // An abstention is its own outcome: not a failed diagnosis, not the top-ranked guess.
    detail.diagnosis = {
      status: "abstained",
      lines: [
        "abstained - evidence below threshold",
        `top score ${(correlation.topScore ?? 0).toFixed(4)}`,
      ],
    };
  }

  if (source.reasoningRun) {
    // The run feeds the diagnosis only once the AI's answer IS the diagnosis. A fallback to the rules, or
    // an AI still reasoning, leaves it not used.
    const feeds = source.diagnosis?.source === "ai" && source.diagnosis.state !== "pending";
    Object.assign(detail, reasoningNodes(source.reasoningRun, feeds));
  } else {
    Object.assign(detail, noRunNodes(source.diagnosis));
  }
  for (const [id, key] of Object.entries(REMEDIATION)) {
    const stage = source.remediation?.[key];
    detail[id] = stage
      ? { status: stage.status, lines: stage.lines }
      : { status: "unavailable", lines: [NOT_EXPOSED] };
  }

  const nodes: GraphNode[] = STAGES.map((stage) => ({
    ...stage,
    ...(detail[stage.id] ?? { status: "pending" as const, lines: [] }),
    current: false,
  }));

  // The furthest stage that actually produced something. A stage whose answer was not used never is:
  // it is not where the incident got to.
  const reached = [...nodes].reverse().find((n) => REACHED.includes(n.status) && !n.notUsed);
  (reached ?? nodes[0]!).current = true;

  return { nodes, edges: EDGES.map(([from, to]) => ({ from, to })) };
}

type Json = Record<string, unknown>;
const isObject = (value: unknown): value is Json =>
  !!value && typeof value === "object" && !Array.isArray(value);
const countOf = (value: unknown): number =>
  Array.isArray(value) ? value.length : isObject(value) ? Object.keys(value).length : 0;

/** The graph's inputs from one /api/v1 incident detail. */
export function graphSourceOf(api: ApiIncidentDetail): GraphSource {
  const pointers = api.evidence_pointers;
  const scope = api.scope;
  const correlation = api.correlation;
  return {
    family: api.summary.failure_family,
    fingerprint: api.summary.fingerprint,
    scope: scope
      ? {
          pod: scope.pod ?? null,
          node: scope.node ?? null,
          upstream: scope.upstream_services,
          downstream: scope.downstream_services,
        }
      : null,
    featureCount: api.evidence.length,
    enrichmentTicks: api.summary.enrichment_ticks,
    sources: pointers
      ? {
          metricQueries: countOf(pointers.prometheus_queries),
          pods: countOf(pointers.pods),
          hasLogs: typeof pointers.loki_query === "string" && pointers.loki_query.length > 0,
          traces: countOf(pointers.trace_ids),
          k8sEvents: countOf(pointers.k8s_event_ids),
        }
      : null,
    correlation: correlation
      ? {
          hypotheses: correlation.hypotheses.map((h) => ({
            category: h.category,
            score: h.hypothesis_score,
          })),
          version: correlation.correlation_version,
          threshold: correlation.abstain_threshold,
          topCategory: correlation.top_category,
          topScore: correlation.top_score,
        }
      : null,
    remediation: api.remediation ?? null,
    reasoningRun: reasoningRunViewOf(
      api.reasoning_run ?? api.shadow,
      correlation?.top_category ?? null,
    ),
    diagnosis: diagnosisViewOf(api.effective_diagnosis),
  };
}
