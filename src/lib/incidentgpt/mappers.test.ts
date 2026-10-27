import { describe, expect, it } from "vitest";
import detailJson from "./fixtures/incident-detail.json";
import aiDetailJson from "./fixtures/incident-detail-ai.json";
import fallbackDetailJson from "./fixtures/incident-detail-fallback.json";
import eventsJson from "./fixtures/incident-events.json";
import metricsMemoryJson from "./fixtures/incident-metrics-memory.json";
import infrastructureJson from "./fixtures/infrastructure.json";
import listJson from "./fixtures/incidents.json";
import metricsJson from "./fixtures/metrics-resources.json";
import statusJson from "./fixtures/status.json";
import {
  humanize,
  toIncidentDetail,
  toIncidentSummaries,
  toIncidentSummary,
  toActivity,
  toDashboard,
  toIncidentTopology,
  toMetricSeries,
  toPipeline,
  toTelemetry,
  toTimeline,
} from "./mappers";
import {
  incidentDetailSchema,
  incidentEventListSchema,
  incidentListSchema,
  incidentMetricsSchema,
  infrastructureSchema,
  resourceMetricsSchema,
  serviceStatusSchema,
  type IncidentSummary as ApiIncidentSummary,
} from "./schemas";

// The recorded fixtures are REAL backend responses, parsed through the authoritative
// schemas first: these tests check what the UI makes of what the backend really says.
const list = incidentListSchema.parse(listJson);
const detail = incidentDetailSchema.parse(detailJson);
const events = incidentEventListSchema.parse(eventsJson);
const status = serviceStatusSchema.parse(statusJson);
const infrastructure = infrastructureSchema.parse(infrastructureJson);
const metrics = resourceMetricsSchema.parse(metricsJson);

const activeItem = list.items.find((item) => item.state === "active")!;
const pastItem = list.items.find((item) => item.state === "past")!;

describe("an incident summary", () => {
  it("carries the backend's fields through under their own meaning", () => {
    const summary = toIncidentSummary(activeItem);
    expect(summary).toMatchObject({
      id: activeItem.incident_id,
      state: "active",
      agedOut: false,
      service: activeItem.workload,
      startedAt: activeItem.first_seen,
      failureFamily: activeItem.failure_family,
      stage: activeItem.pipeline_stage,
      abstained: activeItem.abstained,
      topScore: activeItem.top_score,
      signalCount: activeItem.signal_count,
    });
  });

  it("builds its title only from real fields of the record", () => {
    expect(toIncidentSummary(activeItem).title).toBe("Latency degradation — checkout");
    expect(toIncidentSummary({ ...activeItem, workload: null }).title).toBe("Latency degradation");
    expect(toIncidentSummary({ ...activeItem, failure_family: null, workload: null }).title).toBe(
      "Unclassified incident",
    );
  });

  it("takes the namespace from the fingerprint the backend documents, and nothing from nowhere", () => {
    expect(toIncidentSummary(activeItem).namespace).toBe("demo");
    expect(
      toIncidentSummary({ ...activeItem, fingerprint: "not-a-fingerprint" }).namespace,
    ).toBeNull();
  });

  it("does not invent a severity or a cluster, which the backend does not provide", () => {
    for (const item of list.items) {
      const summary = toIncidentSummary(item);
      expect(summary.severity).toBeNull();
      expect(summary.cluster).toBeNull();
    }
  });

  it("names a root cause only when the backend did, and says so when it abstained", () => {
    const abstained = list.items.find((item) => item.abstained)!;
    expect(toIncidentSummary(abstained).rootCauseSummary).toBeNull();
    expect(toIncidentSummary(abstained).abstained).toBe(true);
    const named = list.items.find((item) => item.top_category)!;
    expect(toIncidentSummary(named).rootCauseSummary).toBe(humanize(named.top_category!));
  });

  it("derives the diagnosis from the rules' own fields for a backend that predates ADR-010", () => {
    const named = toIncidentSummary(list.items.find((item) => item.top_category)!);
    expect(named).toMatchObject({
      diagnosisState: "diagnosed",
      diagnosisSource: "rules",
      diagnosisLabel: "rules",
    });
    const abstained = toIncidentSummary(list.items.find((item) => item.abstained)!);
    expect(abstained).toMatchObject({ diagnosisState: "abstained", diagnosisSource: "rules" });
  });

  it("takes the diagnosis category, not the rules' top category, when the backend names one", () => {
    const item: ApiIncidentSummary = {
      ...activeItem,
      top_category: "cpu_throttling",
      diagnosis_state: "diagnosed",
      diagnosis_category: "memory_exhaustion",
      diagnosis_source: "ai",
      diagnosis_label: "AI diagnosis",
    };
    expect(toIncidentSummary(item)).toMatchObject({
      rootCauseSummary: "Memory exhaustion",
      diagnosisSource: "ai",
      diagnosisLabel: "AI diagnosis",
    });
  });

  it("shows AI abstained as abstained and not as the rules category", () => {
    const item: ApiIncidentSummary = {
      ...activeItem,
      top_category: "memory_exhaustion",
      abstained: false,
      diagnosis_state: "abstained",
      diagnosis_category: null,
      diagnosis_source: "ai",
      diagnosis_label: "AI abstained",
    };
    // The rules ranked a cause; the diagnosis (the AI's) did not name one, and that is what shows.
    expect(toIncidentSummary(item)).toMatchObject({
      rootCauseSummary: null,
      diagnosisState: "abstained",
      diagnosisLabel: "AI abstained",
    });
  });

  it("keeps active and past apart and never calls anything resolved", () => {
    const past = toIncidentSummary(pastItem);
    expect(past.state).toBe("past");
    expect(past.agedOut).toBe(pastItem.aged_out);
    // The whole mapped list, serialised: no resolved/fixed/mitigated claim anywhere.
    expect(JSON.stringify(toIncidentSummaries(list))).not.toMatch(
      /resolved|fixed|mitigated|recovered/i,
    );
  });
});

describe("the pipeline stepper", () => {
  const ids = (stages: ReturnType<typeof toPipeline>) => stages.map((s) => `${s.id}:${s.status}`);

  it("shows the backend's own stages, in the order it reaches them", () => {
    expect(toPipeline("DETECTED", "active").map((s) => s.label)).toEqual([
      "Detected",
      "Context building",
      "Correlating",
      "Diagnosing",
      "Awaiting approval",
      "Remediating",
      "Verifying",
    ]);
  });

  it("marks the stage an ACTIVE incident is at as running, earlier ones done, later ones pending", () => {
    expect(ids(toPipeline("DIAGNOSING", "active"))).toEqual([
      "detected:done",
      "context-building:done",
      "correlating:done",
      "diagnosing:running",
      "awaiting-approval:pending",
      "remediating:pending",
      "verifying:pending",
    ]);
  });

  it("does not claim a PAST incident is still in progress: its last stage is where it got to", () => {
    const stages = toPipeline("AWAITING APPROVAL", "past");
    expect(stages.some((s) => s.status === "running")).toBe(false);
    expect(stages[4]?.status).toBe("done");
    expect(stages[5]?.status).toBe("pending");
  });

  it("marks the failing stage for a terminal failure, and everything done for a verified fix", () => {
    expect(toPipeline("REMEDIATION FAILED", "past")[5]?.status).toBe("failed");
    expect(toPipeline("VERIFICATION FAILED", "past")[6]?.status).toBe("failed");
    expect(toPipeline("REMEDIATION REJECTED", "past")[4]?.status).toBe("failed");
    expect(toPipeline("VERIFIED", "past").every((s) => s.status === "done")).toBe(true);
  });

  it("claims nothing for a stage it does not know", () => {
    expect(toPipeline("SOMETHING NEW", "active").every((s) => s.status === "pending")).toBe(true);
  });
});

describe("an incident in full", () => {
  const view = toIncidentDetail(detail, events);

  it("keeps the incident's own state and the aged-out flag", () => {
    expect(view.state).toBe("past");
    expect(view.agedOut).toBe(true);
    expect(view.fingerprint).toBe(detail.summary.fingerprint);
  });

  it("maps the scope the backend resolved", () => {
    expect(view.scope).toEqual({
      pod: detail.scope!.pod,
      node: detail.scope!.node,
      namespace: "demo",
      deployment: "payment",
      upstreamServices: ["checkout"],
      downstreamServices: [],
    });
    expect(view.namespace).toBe("demo");
  });

  it("maps hypotheses as rules-based scores, not probabilities, in the backend's terms", () => {
    const top = view.hypotheses[0]!;
    expect(top).toMatchObject({
      id: "memory_exhaustion",
      title: "Memory exhaustion",
      score: detail.correlation!.hypotheses[0]!.hypothesis_score,
      origin: "rules",
    });
    expect(top.explanation).toMatch(/^Signals: /);
    expect(view.abstainThreshold).toBe(detail.correlation!.abstain_threshold);
    // A category with no signals says so rather than implying evidence.
    const silent = view.hypotheses.find((h) => h.id === "network_latency")!;
    expect(silent.explanation).toBe("No signals fired for this category.");
  });

  it("links a hypothesis to the evidence features that cite the same sources", () => {
    const top = view.hypotheses[0]!;
    const cited = new Set(detail.correlation!.hypotheses[0]!.supporting_evidence_refs);
    const expected = detail.evidence
      .filter((f) => f.evidence_refs.some((ref) => cited.has(ref)))
      .map((f) => f.feature);
    expect(top.evidenceIds).toEqual(expected);
    expect(expected.length).toBeGreaterThan(0);
  });

  it("presents computed features as derived evidence with no invented timestamp", () => {
    expect(view.evidence).toHaveLength(detail.evidence.length);
    for (const item of view.evidence) {
      expect(item.source).toBe("derived");
      expect(item.at).toBeNull();
    }
    // Features that cite sources come first.
    expect(view.evidence[0]!.resource).not.toBeNull();
  });

  it("carries the backend's own narrative and snapshot", () => {
    expect(view.narrative).toEqual({
      headline: detail.narrative.headline,
      findings: detail.narrative.findings,
      verdictSummary: detail.narrative.verdict.summary,
      nextStep: detail.narrative.verdict.next_step,
      contradictions: detail.narrative.contradictions,
    });
    expect(view.snapshot).toEqual({
      id: detail.snapshot!.evidence_snapshot_id,
      hash: detail.snapshot!.snapshot_hash,
    });
  });

  it("leaves everything the backend does not provide as null, never as a made-up value", () => {
    expect(view.severity).toBeNull();
    expect(view.cluster).toBeNull();
    // Not fetched here, so not claimed: the metrics and the topology's health arrive only with what was read.
    expect(view.metrics).toBeNull();
    expect(view.remediations).toBeNull();
    // The recorded response predates the remediation-state field: nothing is invented for it.
    expect(view.remediationState).toBeNull();
    // The live pipeline runs no LLM, so there is no AI explanation to show.
    expect(detail.diagnosis).toBeNull();
    expect(view.aiExplanation).toBeNull();
  });

  it("shows the backend's remediation stages in order, with its own words, when it reports them", () => {
    const stages = {
      plan: { status: "complete", lines: ["restart_pod -> payment", "risk LOW"] },
      policy: { status: "complete", lines: ["allowed - awaiting human approval", "risk LOW"] },
      approval: { status: "pending", lines: ["awaiting a human decision"] },
      execution: { status: "pending", lines: ["nothing approved yet"] },
      verification: { status: "pending", lines: ["nothing executed yet"] },
    };
    const reported = toIncidentDetail(
      incidentDetailSchema.parse({ ...detailJson, remediation: stages }),
      events,
    );
    expect(reported.remediationState).toEqual([
      { label: "Plan", status: "complete", lines: ["restart_pod -> payment", "risk LOW"] },
      {
        label: "Policy check",
        status: "complete",
        lines: ["allowed - awaiting human approval", "risk LOW"],
      },
      { label: "Human approval", status: "pending", lines: ["awaiting a human decision"] },
      { label: "Execution", status: "pending", lines: ["nothing approved yet"] },
      { label: "Verification", status: "pending", lines: ["nothing executed yet"] },
    ]);
    // Lovable's proposal cards need a command and a blast radius the backend does not give.
    expect(reported.remediations).toBeNull();
  });

  it("treats the raw stored diagnosis as a record, not as text, and says nothing for an older backend", () => {
    // `diagnosis` is the stored AI record; what it means is `effective_diagnosis`. A backend that
    // sends only the raw record has said nothing the UI may display as the AI's explanation.
    const raw = incidentDetailSchema.parse({ ...detailJson, diagnosis: { explanation: "OOM." } });
    const older = toIncidentDetail(raw, events);
    expect(older.aiExplanation).toBeNull();
    expect(older.diagnosis).toBeNull();
    expect(older.seenBefore).toBeNull();
  });

  it("maps an AI diagnosis with its model and rationale", () => {
    const ai = toIncidentDetail(incidentDetailSchema.parse(aiDetailJson), events);
    expect(ai.diagnosis).toMatchObject({
      state: "diagnosed",
      source: "ai",
      label: "AI diagnosis",
      category: "memory_exhaustion",
      model: "lovable-gateway:google/gemini-3.8-flash",
      confidence: 0.85,
      grounded: true,
      fallbackReason: null,
    });
    expect(ai.aiExplanation).toMatch(/^Five OOM kills/);
    expect(ai).toMatchObject({
      diagnosisState: "diagnosed",
      diagnosisSource: "ai",
      diagnosisLabel: "AI diagnosis",
      rootCauseSummary: "Memory exhaustion",
    });
  });

  it("maps a rules fallback with its label, and gives the AI no explanation to show", () => {
    const fallback = toIncidentDetail(incidentDetailSchema.parse(fallbackDetailJson), events);
    expect(fallback.diagnosis).toMatchObject({
      source: "rules",
      label: "rules (AI unavailable)",
      fallbackReason: "timeout",
      explanation: null,
    });
    expect(fallback.aiExplanation).toBeNull();
    expect(fallback).toMatchObject({
      diagnosisSource: "rules",
      diagnosisLabel: "rules (AI unavailable)",
      rootCauseSummary: "Memory exhaustion",
    });
  });

  it("carries what the incident memory recalls, worded from its own fields only", () => {
    const ai = toIncidentDetail(incidentDetailSchema.parse(aiDetailJson), events);
    expect(ai.seenBefore?.text).toBe(
      "7 times - last fix restart_pod - worked 7 of 7 - about 3 min",
    );
    expect(ai.seenBefore?.cases).toHaveLength(3);
    const none = toIncidentDetail(incidentDetailSchema.parse(fallbackDetailJson), events);
    expect(none.seenBefore?.text).toBe("No similar past incident");
    expect(none.seenBefore?.cases).toEqual([]);
  });

  it("shows the incident without a timeline when the events could not be loaded", () => {
    const noTimeline = toIncidentDetail(detail, null);
    expect(noTimeline.timeline).toBeNull();
    expect(noTimeline.hypotheses.length).toBeGreaterThan(0);
  });
});

describe("the timeline", () => {
  const timeline = toTimeline(events);

  it("has one entry per recorded event, in order, with the event's own time", () => {
    expect(timeline).toHaveLength(events.items.length);
    expect(timeline.map((e) => e.id)).toEqual(events.items.map((e) => String(e.event_id)));
    expect(timeline[0]!.at).toBe(events.items[0]!.occurred_at);
  });

  it("reads the real payloads, not guesses", () => {
    expect(timeline[0]).toMatchObject({ kind: "detection", title: "Incident detected" });
    expect(timeline[0]!.detail).toBe("OOMKilled · namespace demo");
    const correlated = timeline.find((e) => e.title.startsWith("Correlated"))!;
    expect(correlated.detail).toMatch(/candidate · Memory exhaustion · score 0\.\d\d/);
    expect(timeline.find((e) => e.title === "Evidence snapshot frozen")!.detail).toMatch(
      /^sha256 [0-9a-f]{12}…$/,
    );
  });

  it("falls back to the event's own name for a type it does not know", () => {
    const unknown = incidentEventListSchema.parse({
      incident_id: events.incident_id,
      next_after: 1,
      items: [
        {
          event_id: 1,
          event_type: "something_new_happened",
          occurred_at: "2026-10-15T00:00:00Z",
          actor_type: "system",
          actor_id: null,
          payload: { whatever: true },
        },
      ],
    });
    expect(toTimeline(unknown)[0]).toMatchObject({ title: "Something new happened", kind: "note" });
  });

  const recorded = (event_type: string, payload: unknown) =>
    incidentEventListSchema.parse({
      incident_id: events.incident_id,
      next_after: 1,
      items: [
        {
          event_id: 1,
          event_type,
          occurred_at: "2026-10-21T21:00:00Z",
          actor_type: "system",
          actor_id: "reasoning-shadow",
          payload,
        },
      ],
    });

  it("labels an LLM shadow result as shadow, so it is not read as the diagnosis", () => {
    const entry = toTimeline(
      recorded("reasoning_shadow", {
        mode: "shadow",
        result: { decision: "confirm_candidate", selected_hypothesis: "memory_exhaustion" },
      }),
    )[0];
    expect(entry).toMatchObject({
      kind: "note",
      title: "LLM shadow result",
      detail: "Memory exhaustion · not the diagnosis",
    });
    const abstained = toTimeline(
      recorded("reasoning_shadow", { result: { decision: "abstain", selected_hypothesis: null } }),
    )[0];
    expect(abstained!.detail).toBe("abstained · not the diagnosis");
  });

  it("names the AI's diagnosis and a fallback to the rules for what they are", () => {
    const diagnosed = toTimeline(
      recorded("diagnosed", {
        status: "diagnosed",
        category: "memory_exhaustion",
        provider: "lovable-gateway",
        model: "google/gemini-3.8-flash",
      }),
    )[0];
    expect(diagnosed).toMatchObject({
      title: "AI diagnosis",
      detail: "Memory exhaustion · lovable-gateway:google/gemini-3.8-flash",
    });
    const abstained = toTimeline(recorded("diagnosed", { status: "abstained", category: null }))[0];
    expect(abstained!.detail).toBe("abstained");
    const proposed = toTimeline(
      recorded("diagnosed", { status: "proposed", proposed_cause: "dns_failure" }),
    )[0];
    expect(proposed!.detail).toBe("proposed Dns failure");
    expect(toTimeline(recorded("diagnosed", "text"))[0]).toMatchObject({
      title: "AI diagnosis",
      detail: "no cause named",
    });
    expect(
      toTimeline(
        recorded("diagnosis_fallback", { status: "fallback", fallback_reason: "timeout" }),
      )[0],
    ).toMatchObject({ title: "Rules diagnosis (AI did not decide)", detail: "Timeout" });
  });

  it("reads a shadow result with nothing in it without throwing", () => {
    for (const payload of [null, {}, { result: "text" }, "text"]) {
      expect(toTimeline(recorded("reasoning_shadow", payload))[0]).toMatchObject({
        title: "LLM shadow result",
        detail: "no cause named · not the diagnosis",
      });
    }
  });

  it("shows a failed shadow run with its error, shortened", () => {
    const long = "ConnectError: " + "x".repeat(400);
    const entry = toTimeline(recorded("reasoning_shadow_failed", { error: long }))[0]!;
    expect(entry.title).toBe("LLM shadow run failed");
    expect(entry.detail).toHaveLength(160);
    expect(toTimeline(recorded("reasoning_shadow_failed", {}))[0]!.detail).toBeUndefined();
  });

  it("puts shadow runs in the activity feed under the same labels", () => {
    const feed = toActivity(
      "inc-1",
      recorded("reasoning_shadow", { result: { selected_hypothesis: "cpu_throttling" } }),
    );
    expect(feed[0]).toMatchObject({
      type: "reasoning_shadow",
      label: "LLM shadow result",
      detail: "Cpu throttling · not the diagnosis",
    });
  });
});

describe("the activity feed", () => {
  const feed = toActivity(detail.summary.incident_id, events);

  it("is the incident's own recorded events, in the order recorded, tied to that incident", () => {
    expect(feed).toHaveLength(events.items.length);
    expect(feed.every((e) => e.incidentId === detail.summary.incident_id)).toBe(true);
    expect(feed.map((e) => e.type)).toEqual(events.items.map((e) => e.event_type));
    expect(feed.map((e) => e.at)).toEqual(events.items.map((e) => e.occurred_at));
  });

  it("labels each event from its real payload, the same way the investigation timeline does", () => {
    expect(feed[0]).toMatchObject({
      label: "Incident detected",
      detail: "OOMKilled · namespace demo",
    });
    expect(feed.find((e) => e.type === "correlated")!.detail).toMatch(
      /candidate · Memory exhaustion · score 0\.\d\d/,
    );
    // ids are unique even across incidents, so two incidents' feeds can never collide
    expect(new Set(feed.map((e) => e.id)).size).toBe(feed.length);
    expect(feed[0]!.id.startsWith(detail.summary.incident_id)).toBe(true);
  });
});

describe("the dashboard", () => {
  const dashboard = toDashboard(list, status, null);

  it("reports the backend's own counts, window and database state", () => {
    expect(dashboard.activeIncidents).toBe(list.counts.active);
    expect(dashboard.pastIncidents).toBe(list.counts.past);
    expect(dashboard.activeWindowMinutes).toBe(list.active_window_minutes);
    expect(dashboard.database).toBe("ok");
    expect(dashboard.recentIncidents.length).toBeLessThanOrEqual(5);
  });

  it("does not make up telemetry: with none given there is no cluster, node, resource or topology data", () => {
    expect(dashboard.telemetry).toBeNull();
  });

  it("carries the activity it is given, and none when there is none", () => {
    expect(dashboard.activity).toBeNull();
    const feed = toActivity(detail.summary.incident_id, events);
    expect(toDashboard(list, status, feed).activity).toBe(feed);
  });

  it("does not claim a database state it was not told", () => {
    expect(toDashboard(list, null, null).database).toBeNull();
  });
});

// The incident page's two panels that were empty: the incident's own numbers, and the services around it.
// The metrics fixture is the backend's own code run against the live Prometheus (see the schema test); the
// topology is built only from what the backend resolved for the incident and what the infrastructure view says.
describe("an incident's own metrics", () => {
  const metrics = incidentMetricsSchema.parse(metricsMemoryJson);
  const NAMES = [
    "memory_ratio",
    "cpu_usage_ratio",
    "cpu_throttled_pct",
    "replicas_unavailable",
    "container_restarts",
  ];

  it("maps each recorded series to a chart series, point for point, with nothing filled in", () => {
    const series = toMetricSeries(metrics);
    expect(series.map((s) => s.key)).toEqual(NAMES);
    expect(series[0]).toMatchObject({
      key: "memory_ratio",
      label: "Memory, % of limit (highest pod)",
      unit: "%",
    });
    // The restart series has fewer points than the others (Prometheus had no answer at some steps): it keeps
    // exactly the points it has, and is not padded to match its neighbours.
    for (const [index, s] of series.entries()) {
      expect(s.points).toHaveLength(metrics.series[index]!.points.length);
    }
    expect(series[0]!.points[0]).toEqual({
      t: metrics.series[0]!.points[0]!.t,
      v: metrics.series[0]!.points[0]!.value,
    });
  });

  it("puts the series, and what could not be read, on the incident", () => {
    const view = toIncidentDetail(detail, events, { metrics });
    expect(view.metrics?.map((s) => s.key)).toEqual(NAMES);
    expect(view.metricsUnavailable).toEqual([]);

    const partial = incidentMetricsSchema.parse({
      ...metricsMemoryJson,
      series: metricsMemoryJson.series.slice(0, 2),
      unavailable: ["cpu_throttled_pct", "replicas_unavailable", "container_restarts"],
    });
    const some = toIncidentDetail(detail, events, { metrics: partial });
    expect(some.metrics).toHaveLength(2);
    expect(some.metricsUnavailable).toEqual([
      "cpu_throttled_pct",
      "replicas_unavailable",
      "container_restarts",
    ]);
  });

  it("is null when the metrics could not be loaded at all, and empty when Prometheus had nothing", () => {
    expect(toIncidentDetail(detail, events).metrics).toBeNull();
    expect(toIncidentDetail(detail, events, { metrics: null }).metrics).toBeNull();
    const nothing = incidentMetricsSchema.parse({
      ...metricsMemoryJson,
      series: [],
      unavailable: NAMES,
    });
    const view = toIncidentDetail(detail, events, { metrics: nothing });
    expect(view.metrics).toEqual([]);
    expect(view.metricsUnavailable).toEqual(NAMES);
  });
});

describe("an incident's dependency topology", () => {
  const scope = toIncidentDetail(detail, events).scope!;
  const infra = infrastructureSchema.parse(infrastructureJson);
  const withStatus = (name: string, status: "healthy" | "degraded" | "critical" | "unknown") =>
    infrastructureSchema.parse({
      ...infrastructureJson,
      topology: {
        ...infrastructureJson.topology,
        nodes: infrastructureJson.topology.nodes.map((n) =>
          n.id === `workload:${name}` ? { ...n, status } : n,
        ),
      },
    });

  it("draws the incident's service with the services the backend resolved around it", () => {
    const topology = toIncidentTopology(scope, infra)!;
    expect(topology.nodes.map((n) => n.id).sort()).toEqual(["checkout", "payment"]);
    // The backend's upstream services call this one: the edge points from them to it.
    expect(topology.edges).toEqual([{ from: "checkout", to: "payment" }]);
    expect(topology.nodes.find((n) => n.id === "payment")).toMatchObject({
      label: "payment",
      kind: "service",
      health: "healthy",
    });
  });

  it("points downstream services the other way, and shows a service on both sides once", () => {
    const wide = {
      ...scope,
      upstreamServices: ["checkout", "inventory"],
      downstreamServices: ["inventory", "ledger"],
    };
    const topology = toIncidentTopology(wide, infra)!;
    expect(topology.nodes.map((n) => n.id).sort()).toEqual([
      "checkout",
      "inventory",
      "ledger",
      "payment",
    ]);
    expect(topology.edges).toEqual(
      expect.arrayContaining([
        { from: "checkout", to: "payment" },
        { from: "inventory", to: "payment" },
        { from: "payment", to: "inventory" },
        { from: "payment", to: "ledger" },
      ]),
    );
    expect(topology.edges).toHaveLength(4);
  });

  it("takes each service's health from the infrastructure view, and says unknown where it does not", () => {
    const worse = toIncidentTopology(scope, withStatus("payment", "critical"))!;
    expect(worse.nodes.find((n) => n.id === "payment")!.health).toBe("down");
    const degraded = toIncidentTopology(scope, withStatus("checkout", "degraded"))!;
    expect(degraded.nodes.find((n) => n.id === "checkout")!.health).toBe("degraded");
    // The backend resolved a service the infrastructure view does not list: unknown, not healthy.
    const unlisted = toIncidentTopology({ ...scope, downstreamServices: ["ledger"] }, infra)!;
    expect(unlisted.nodes.find((n) => n.id === "ledger")!.health).toBe("unknown");
    // No infrastructure view at all: everything unknown, nothing assumed healthy.
    const blind = toIncidentTopology(scope, null)!;
    expect(blind.nodes.every((n) => n.health === "unknown")).toBe(true);
  });

  it("is one node when the incident has no neighbours, and null when it has no service to draw", () => {
    const alone = toIncidentTopology(
      { ...scope, upstreamServices: [], downstreamServices: [] },
      infra,
    )!;
    expect(alone.nodes).toHaveLength(1);
    expect(alone.edges).toEqual([]);
    expect(toIncidentTopology(null, infra)).toBeNull();
    expect(toIncidentTopology({ ...scope, deployment: null, pod: null }, infra)).toBeNull();
  });

  it("falls back to the pod's name when the backend resolved no deployment", () => {
    const topology = toIncidentTopology({ ...scope, deployment: null }, infra)!;
    expect(topology.nodes.some((n) => n.id === scope.pod)).toBe(true);
  });

  it("puts it on the incident, and leaves it null for an incident with no scope", () => {
    expect(toIncidentDetail(detail, events, { infrastructure: infra }).topology?.edges).toEqual([
      { from: "checkout", to: "payment" },
    ]);
    // Without the infrastructure view the services still come from the incident's scope; only their health is unknown.
    const noInfra = toIncidentDetail(detail, events).topology!;
    expect(noInfra.nodes.map((n) => n.id).sort()).toEqual(["checkout", "payment"]);
    expect(noInfra.nodes.every((n) => n.health === "unknown")).toBe(true);
    const unscoped = incidentDetailSchema.parse({ ...detailJson, scope: null });
    expect(toIncidentDetail(unscoped, events, { infrastructure: infra }).topology).toBeNull();
  });
});

describe("the cluster telemetry", () => {
  const telemetry = toTelemetry(infrastructure, metrics)!;

  it("is the dashboard's telemetry when it is given, and carries the namespace the topology covers", () => {
    expect(toDashboard(list, status, null, telemetry).telemetry).toBe(telemetry);
    expect(telemetry.namespace).toBe(infrastructure.namespace);
    expect(telemetry.asOf).toBe(infrastructure.as_of);
  });

  it("draws the cluster line as the plain average of the nodes, to one decimal, never more precise", () => {
    const series = telemetry.cpu!;
    expect(series.cluster).toHaveLength(metrics.cpu!.points.length);
    metrics.cpu!.points.forEach((point, index) => {
      const values = Object.values(point.values);
      const mean = values.reduce((sum, value) => sum + value, 0) / values.length;
      expect(series.cluster[index]).toEqual({ t: point.t, cluster: Math.round(mean * 10) / 10 });
    });
  });

  it("keeps each node's own values by time, under the node's name", () => {
    const series = telemetry.memory!;
    expect(series.nodes).toEqual(metrics.memory!.nodes);
    expect(series.byNode[0]).toEqual({
      t: metrics.memory!.points[0]!.t,
      ...metrics.memory!.points[0]!.values,
    });
  });

  it("maps the network series under the units the backend used", () => {
    expect(telemetry.network!.points).toHaveLength(metrics.network!.length);
    expect(telemetry.network!.points[0]).toEqual({
      t: metrics.network![0]!.t,
      rx: metrics.network![0]!.rx_mb_s,
      tx: metrics.network![0]!.tx_mb_s,
      errors: metrics.network![0]!.errors_per_s,
    });
  });

  it("maps the Kubernetes counts, and adds no per-service health the backend does not have", () => {
    expect(telemetry.kube).toEqual({
      pods: infrastructure.kube!.pods,
      nodes: {
        ready: infrastructure.kube!.nodes.ready,
        notReady: infrastructure.kube!.nodes.not_ready,
      },
      deployments: infrastructure.kube!.deployments,
    });
    expect(telemetry.kube).not.toHaveProperty("services");
  });

  it("maps the topology: workloads become services, edges keep their direction", () => {
    const topology = telemetry.topology!;
    expect(topology.nodes).toHaveLength(infrastructure.topology!.nodes.length);
    for (const node of infrastructure.topology!.nodes) {
      expect(topology.nodes.find((n) => n.id === node.id)).toEqual({
        id: node.id,
        kind: node.kind === "workload" ? "service" : "node",
        name: node.name,
        status: node.status,
      });
    }
    expect(topology.edges).toEqual(
      infrastructure.topology!.edges.map((e) => ({ from: e.source, to: e.target })),
    );
  });

  it("lists the cluster under the name it was configured with, up while some node is ready", () => {
    expect(telemetry.clusters).toEqual([{ name: infrastructure.cluster_name, available: true }]);
    const allDown = toTelemetry(
      { ...infrastructure, nodes: infrastructure.nodes!.map((n) => ({ ...n, ready: false })) },
      metrics,
    )!;
    expect(allDown.clusters).toEqual([{ name: infrastructure.cluster_name, available: false }]);
  });

  it("lists no cluster when the backend has no name for it, rather than inventing one", () => {
    expect(toTelemetry({ ...infrastructure, cluster_name: null }, metrics)!.clusters).toEqual([]);
    expect(toTelemetry({ ...infrastructure, nodes: null }, metrics)!.clusters).toEqual([]);
  });

  it("names the nodes under pressure, and none when there is none", () => {
    expect(telemetry.cpu!.pressure).toEqual([]);
    const pressured = toTelemetry(
      {
        ...infrastructure,
        nodes: infrastructure.nodes!.map((n, i) =>
          i === 1 ? { ...n, pressure: ["DiskPressure"] } : n,
        ),
      },
      metrics,
    )!;
    expect(pressured.cpu!.pressure).toEqual([infrastructure.nodes![1]!.name]);
    expect(pressured.memory!.pressure).toEqual([infrastructure.nodes![1]!.name]);
  });

  it("leaves a part null when the backend could not read it, and keeps the parts it could", () => {
    const partial = toTelemetry(
      { ...infrastructure, topology: null, unavailable: ["topology"] },
      { ...metrics, cpu: null, network: null, unavailable: ["cpu", "network"] },
    )!;
    expect(partial.topology).toBeNull();
    expect(partial.cpu).toBeNull();
    expect(partial.network).toBeNull();
    expect(partial.memory).not.toBeNull();
    expect(partial.kube).not.toBeNull();
  });

  it("works from one endpoint alone", () => {
    const onlyInfrastructure = toTelemetry(infrastructure, null)!;
    expect(onlyInfrastructure.kube).not.toBeNull();
    expect(onlyInfrastructure.cpu).toBeNull();
    const onlyMetrics = toTelemetry(null, metrics)!;
    expect(onlyMetrics.cpu).not.toBeNull();
    expect(onlyMetrics.kube).toBeNull();
    expect(onlyMetrics.namespace).toBeNull();
    expect(onlyMetrics.clusters).toEqual([]);
    expect(onlyMetrics.asOf).toBe(metrics.as_of);
  });

  it("is null, not a page of empty panels, when there is nothing to show", () => {
    expect(toTelemetry(null, null)).toBeNull();
    expect(
      toTelemetry(
        { ...infrastructure, cluster_name: null, nodes: null, kube: null, topology: null },
        { ...metrics, cpu: null, memory: null, network: null },
      ),
    ).toBeNull();
  });
});
