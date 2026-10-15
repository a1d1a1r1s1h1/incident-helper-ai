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

export const incidentDetailSchema = z.object({
  summary: incidentSummarySchema,
  scope: scopeSchema.nullable(),
  correlation: correlationSchema.nullable(),
  evidence: z.array(evidenceFeatureSchema),
  evidence_pointers: z.record(z.string(), z.json()).nullable(),
  narrative: narrativeSchema,
  // The LLM's diagnosis. Null: the live pipeline is rules-only.
  diagnosis: z.record(z.string(), z.json()).nullable(),
  snapshot: z
    .object({ evidence_snapshot_id: z.string(), snapshot_hash: z.string().nullable() })
    .nullable(),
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

export type IncidentSummary = z.infer<typeof incidentSummarySchema>;
export type IncidentList = z.infer<typeof incidentListSchema>;
export type IncidentDetail = z.infer<typeof incidentDetailSchema>;
export type IncidentEvent = z.infer<typeof incidentEventSchema>;
export type IncidentEventList = z.infer<typeof incidentEventListSchema>;
export type ServiceStatus = z.infer<typeof serviceStatusSchema>;

/** Where a result came from. "fixture" only ever appears when explicitly enabled. */
export type DataSource = "live" | "fixture";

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

export type ApiSuccess<T> = { ok: true; source: DataSource; fetchedAt: string; data: T };

/** What the server functions return: a result or a typed failure, never sample data in place of one. */
export type ApiResult<T> = ApiSuccess<T> | ApiFailure;
