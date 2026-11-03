/**
 * Response schemas for the IncidentGPT backend's read-only JSON API (/api/v1).
 *
 * Mirrors the backend's committed contract (docs/api/openapi.json in the
 * `incidentgpt` repo). Every backend response is validated against these at the
 * server boundary, so a backend change that breaks the contract fails loudly as a
 * "bad_response" instead of rendering wrong data. Typed objects ignore keys the
 * backend adds later (so an additive change does not break the UI); a missing or
 * mistyped required field does.
 *
 * Safe to import anywhere, including the browser: no secrets, no server code.
 */
import { z } from "zod";

export const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// Who made the diagnosis and where it stands (ADR-010). `top_category` and `abstained` below are the
// RULES' own conclusion either way; these say what the incident's diagnosis actually is. All of the
// summary's diagnosis fields are `.nullish()` so a backend that predates them still parses: the
// mapper then derives the diagnosis from the rules' fields, which is what such a backend meant.
export const diagnosisStateSchema = z.enum(["pending", "diagnosed", "proposed", "abstained"]);
export const diagnosisSourceSchema = z.enum(["rules", "ai"]);

// "resolved" is deliberately not a state: nothing in the pipeline verifies that an
// old incident was fixed, so the backend only ever says "active" or "past".
export const incidentSummarySchema = z.object({
  incident_id: z.string(),
  status: z.string(),
  state: z.enum(["active", "past"]),
  aged_out: z.boolean(),
  detected_at: z.string(),
  first_seen: z.string(),
  signal_count: z.number(),
  fingerprint: z.string(),
  failure_family: z.string().nullable(),
  workload: z.string().nullable(),
  decision: z.string().nullable(),
  top_category: z.string().nullable(),
  top_score: z.number().nullable(),
  abstained: z.boolean(),
  pipeline_version: z.string().nullable(),
  pipeline_stage: z.string(),
  enrichment_ticks: z.number(),
  diagnosis_state: diagnosisStateSchema.nullish(),
  diagnosis_category: z.string().nullish(),
  diagnosis_source: diagnosisSourceSchema.nullish(),
  diagnosis_label: z.string().nullish(),
});

export const incidentListSchema = z.object({
  items: z.array(incidentSummarySchema),
  counts: z.object({ active: z.number(), past: z.number() }),
  as_of: z.string(),
  active_window_minutes: z.number(),
});

export const scopeSchema = z.object({
  pod: z.string().nullish(),
  node: z.string().nullish(),
  namespace: z.string().nullish(),
  deployment: z.string().nullish(),
  replicaset: z.string().nullish(),
  services: z.array(z.string()).default([]),
  upstream_services: z.array(z.string()).default([]),
  downstream_services: z.array(z.string()).default([]),
});

export const hypothesisSchema = z.object({
  category: z.string(),
  hypothesis_score: z.number(),
  signals: z.array(
    z.object({ name: z.string(), activation: z.number(), contribution: z.number() }),
  ),
  supporting_evidence_refs: z.array(z.string()),
});

export const correlationSchema = z.object({
  decision: z.string().nullable(),
  top_category: z.string().nullable(),
  top_score: z.number().nullable(),
  abstain_threshold: z.number().nullable(),
  correlation_version: z.string().nullable(),
  hypotheses: z.array(hypothesisSchema),
});

export const evidenceFeatureSchema = z.object({
  feature: z.string(),
  value: z.json(),
  detail: z.record(z.string(), z.json()).nullish(),
  evidence_refs: z.array(z.string()),
});

export const narrativeSchema = z.object({
  headline: z.string(),
  findings: z.array(z.string()),
  verdict: z.object({
    decided: z.boolean(),
    category: z.string().nullable(),
    score: z.number().nullable(),
    summary: z.string(),
    next_step: z.string(),
  }),
  contradictions: z.array(z.string()),
});

export const remediationStageSchema = z.object({
  status: z.enum(["pending", "complete", "abstained", "denied", "rejected", "failed"]),
  lines: z.array(z.string()),
});

// What the backend console planned, allowed, approved, executed and verified. Read-only.
export const remediationSchema = z.object({
  plan: remediationStageSchema,
  policy: remediationStageSchema,
  approval: remediationStageSchema,
  execution: remediationStageSchema,
  verification: remediationStageSchema,
});

// What the incident's diagnosis is, and who made it (ADR-010). `source` is "ai" when the AI decided; a "rules"
// result after the AI failed carries a `fallback_reason` and says so in `label`. "proposed" is a cause outside
// the remediation catalog: shown, never planned from. An AI abstention stays "abstained" (no fallback).
export const effectiveDiagnosisSchema = z.object({
  state: diagnosisStateSchema,
  source: diagnosisSourceSchema,
  label: z.string(),
  category: z.string().nullable(),
  proposed_cause: z.string().nullable(),
  explanation: z.string().nullable(),
  confidence: z.number().nullable(),
  model: z.string().nullable(),
  grounded: z.boolean().nullable(),
  fallback_reason: z.enum(["ai_failed", "ungrounded", "timeout", "not_run"]).nullable(),
  similar_cases: z.array(z.string()),
  cases_unavailable: z.string().nullable(),
  generated_at: z.string().nullable(),
});

// What the incident memory recalls for an incident like this one (ADR-011). A record of history: how often
// it was seen, what was tried and how it turned out. `unavailable` means the past could not be read, which is
// never the same as an empty history.
export const seenBeforeSchema = z.object({
  occurrences: z.number(),
  attempts: z.number(),
  last_seen: z.string().nullable(),
  actions: z.array(
    z.object({ action: z.string(), verified: z.number(), not_verified: z.number() }),
  ),
  average_seconds_to_resolve: z.number().nullable(),
  recent_cases: z.array(
    z.object({
      case_id: z.string(),
      concluded_at: z.string(),
      outcome: z.string(),
      action: z.string().nullable(),
      workload: z.string(),
      confirmation: z.string(),
      disputed: z.boolean(),
    }),
  ),
  unavailable: z.string().nullable(),
});

// One AI reasoning run. It may be the diagnosis or, after a fallback, only a record of what the AI said;
// `effective_diagnosis` says which.
export const reasoningRetrievalSchema = z.object({
  enabled: z.boolean(),
  error: z.boolean(),
  categories: z.array(z.string()),
  chunk_ids: z.array(z.string()),
  knowledge_versions: z.array(z.string()),
});

export const reasoningRunSchema = z.object({
  // The backend labelled every run "shadow" until it dropped shadow mode; it now says "ai".
  mode: z.enum(["ai", "shadow"]),
  configuration: z.string().nullable(),
  generated_at: z.string().nullable(),
  duration_seconds: z.number().nullable(),
  provider: z.string().nullable(),
  model: z.string().nullable(),
  prompt_version: z.string().nullable(),
  decision: z.string().nullable(),
  selected_hypothesis: z.string().nullable(),
  alternative_hypothesis: z.string().nullable(),
  reasoning_confidence: z.number().nullable(),
  needs_more_data: z.boolean().nullable(),
  rationale: z.string().nullable(),
  supporting_evidence: z.array(z.string()),
  contradictory_evidence: z.array(z.string()),
  grounded: z.boolean().nullable(),
  grounding_problems: z.array(z.string()),
  evidence_calls: z.number().nullable(),
  retrieval: reasoningRetrievalSchema.nullable(),
});

export const incidentDetailSchema = z.object({
  summary: incidentSummarySchema,
  scope: scopeSchema.nullable(),
  correlation: correlationSchema.nullable(),
  evidence: z.array(evidenceFeatureSchema),
  evidence_pointers: z.record(z.string(), z.json()).nullable(),
  narrative: narrativeSchema,
  // The raw stored AI record (ADR-010): null unless the AI decided. It is a record, not display text:
  // `effective_diagnosis` is what it means, and the only thing the UI reads.
  diagnosis: z.record(z.string(), z.json()).nullable(),
  // Absent from a backend older than ADR-010: the UI then derives the diagnosis from the rules' fields.
  effective_diagnosis: effectiveDiagnosisSchema.nullish(),
  // Absent from a backend older than ADR-011, null when it has nothing to say (no scope yet).
  seen_before: seenBeforeSchema.nullish(),
  // Absent from a backend older than the remediation-state endpoint: the graph then shows
  // those five stages as unavailable instead of guessing.
  remediation: remediationSchema.nullish(),
  // The AI reasoning run: null when none was recorded (the graph then says why there is none). Newer
  // backends send `reasoning_run`; until they all do, it still arrives under its old name, `shadow`.
  reasoning_run: reasoningRunSchema.nullish(),
  shadow: reasoningRunSchema.nullish(),
  snapshot: z
    .object({ evidence_snapshot_id: z.string(), snapshot_hash: z.string().nullable() })
    .nullable(),
});

// One incident's own numbers over its evidence window, read from Prometheus by the backend. A series it could
// not read is absent and named in `unavailable`: never a zero, never a default. Where several pods answer, the
// series is the highest of them at each time (the label says so).
export const incidentMetricsSchema = z.object({
  as_of: z.string(),
  window_start: z.string(),
  window_end: z.string(),
  step_seconds: z.number(),
  series: z.array(
    z.object({
      name: z.string(),
      label: z.string(),
      unit: z.enum(["%", "replicas", "restarts"]),
      points: z.array(z.object({ t: z.string(), value: z.number() })),
    }),
  ),
  unavailable: z.array(z.string()),
});

export const incidentEventSchema = z.object({
  event_id: z.number(),
  event_type: z.string(),
  occurred_at: z.string(),
  actor_type: z.string(),
  actor_id: z.string().nullable(),
  payload: z.json(),
});

export const incidentEventListSchema = z.object({
  incident_id: z.string(),
  items: z.array(incidentEventSchema),
  next_after: z.number(),
});

export const serviceStatusSchema = z.object({
  service: z.string(),
  api_version: z.string(),
  time: z.string(),
  database: z.enum(["ok", "unavailable"]),
});

// --- infrastructure and resource metrics (read from Prometheus by the backend) -------------
// Every optional part is nullable on purpose: null means the backend could not read it (and
// names it in `unavailable`). It is never a zero or a default, so the UI says "unavailable".

export const nodeHealthSchema = z.object({
  name: z.string(),
  ready: z.boolean(),
  pressure: z.array(z.string()),
});

export const kubeHealthSchema = z.object({
  pods: z.object({
    running: z.number(),
    pending: z.number(),
    failed: z.number(),
    restarting: z.number(),
  }),
  nodes: z.object({ ready: z.number(), not_ready: z.number() }),
  deployments: z.object({ available: z.number(), degraded: z.number() }),
});

export const topologySchema = z.object({
  nodes: z.array(
    z.object({
      id: z.string(),
      kind: z.enum(["node", "workload"]),
      name: z.string(),
      status: z.enum(["healthy", "degraded", "critical", "unknown"]),
    }),
  ),
  edges: z.array(z.object({ source: z.string(), target: z.string() })),
});

export const infrastructureSchema = z.object({
  as_of: z.string(),
  namespace: z.string(),
  cluster_name: z.string().nullable(),
  nodes: z.array(nodeHealthSchema).nullable(),
  kube: kubeHealthSchema.nullable(),
  topology: topologySchema.nullable(),
  unavailable: z.array(z.string()),
});

export const nodeSeriesSchema = z.object({
  nodes: z.array(z.string()),
  points: z.array(z.object({ t: z.string(), values: z.record(z.string(), z.number()) })),
});

export const resourceMetricsSchema = z.object({
  as_of: z.string(),
  minutes: z.number(),
  step_seconds: z.number(),
  cpu: nodeSeriesSchema.nullable(),
  memory: nodeSeriesSchema.nullable(),
  network: z
    .array(
      z.object({
        t: z.string(),
        rx_mb_s: z.number(),
        tx_mb_s: z.number(),
        errors_per_s: z.number(),
      }),
    )
    .nullable(),
  unavailable: z.array(z.string()),
});

export type EffectiveDiagnosis = z.infer<typeof effectiveDiagnosisSchema>;
export type SeenBefore = z.infer<typeof seenBeforeSchema>;
export type IncidentSummary = z.infer<typeof incidentSummarySchema>;
export type IncidentList = z.infer<typeof incidentListSchema>;
export type IncidentDetail = z.infer<typeof incidentDetailSchema>;
export type IncidentMetrics = z.infer<typeof incidentMetricsSchema>;
export type IncidentEvent = z.infer<typeof incidentEventSchema>;
export type IncidentEventList = z.infer<typeof incidentEventListSchema>;
export type ServiceStatus = z.infer<typeof serviceStatusSchema>;
export type Infrastructure = z.infer<typeof infrastructureSchema>;
export type ResourceMetrics = z.infer<typeof resourceMetricsSchema>;

export type ApiFailureKind =
  | "not_configured"
  | "unreachable"
  | "unauthorized"
  | "forbidden"
  | "not_found"
  | "bad_request"
  | "bad_response"
  | "upstream";

export type ApiFailure = {
  ok: false;
  error: { kind: ApiFailureKind; message: string; status?: number };
};

export type ApiSuccess<T> = { ok: true; fetchedAt: string; data: T };

/** What the server functions return: live data or a typed failure. Never sample data in place of one. */
export type ApiResult<T> = ApiSuccess<T> | ApiFailure;
