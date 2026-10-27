import { describe, expect, it } from "vitest";
import detail from "./fixtures/incident-detail.json";
import aiDetail from "./fixtures/incident-detail-ai.json";
import fallbackDetail from "./fixtures/incident-detail-fallback.json";
import events from "./fixtures/incident-events.json";
import metricsFailedDeployment from "./fixtures/incident-metrics-failed-deployment.json";
import metricsMemory from "./fixtures/incident-metrics-memory.json";
import infrastructure from "./fixtures/infrastructure.json";
import incidents from "./fixtures/incidents.json";
import metrics from "./fixtures/metrics-resources.json";
import status from "./fixtures/status.json";
import {
  incidentDetailSchema,
  incidentEventListSchema,
  incidentListSchema,
  incidentMetricsSchema,
  infrastructureSchema,
  resourceMetricsSchema,
  serviceStatusSchema,
} from "./schemas";

// The fixtures are real responses recorded from the IncidentGPT backend. If the
// backend's contract (docs/api/openapi.json in the backend repo) changes and the
// schemas here do not follow, these fail -- which is the point.
describe("the response schemas accept what the real backend returns", () => {
  it("parses the incident list", () => {
    const parsed = incidentListSchema.parse(incidents);
    expect(parsed.items.length).toBeGreaterThan(0);
    expect(parsed.counts.active + parsed.counts.past).toBeGreaterThan(0);
    expect(parsed.items.every((i) => ["active", "past"].includes(i.state))).toBe(true);
  });

  it("parses one incident in full", () => {
    const parsed = incidentDetailSchema.parse(detail);
    expect(parsed.summary.workload).toBe("payment");
    expect(parsed.correlation?.hypotheses.length).toBeGreaterThan(1);
    expect(parsed.evidence.length).toBeGreaterThan(5);
    expect(parsed.snapshot?.snapshot_hash).toMatch(/^[0-9a-f]{64}$/);
    expect(parsed.diagnosis).toBeNull();
  });

  it("parses the event timeline", () => {
    const parsed = incidentEventListSchema.parse(events);
    expect(parsed.items.at(0)?.event_type).toBe("detected");
    expect(parsed.next_after).toBe(parsed.items.at(-1)?.event_id);
  });

  it("parses the service status", () => {
    expect(serviceStatusSchema.parse(status).api_version).toBe("v1");
  });
});

describe("the schemas refuse a response that is not the contract", () => {
  it("rejects a summary missing a required field", () => {
    const broken = structuredClone(incidents) as { items: Record<string, unknown>[] };
    delete broken.items[0]!.state;
    expect(incidentListSchema.safeParse(broken).success).toBe(false);
  });

  it("rejects a state the contract does not define, such as 'resolved'", () => {
    const broken = structuredClone(incidents) as { items: Record<string, unknown>[] };
    broken.items[0]!.state = "resolved";
    expect(incidentListSchema.safeParse(broken).success).toBe(false);
  });

  it("rejects a score that is not a number", () => {
    const broken = structuredClone(detail) as {
      correlation: { hypotheses: Record<string, unknown>[] };
    };
    broken.correlation.hypotheses[0]!.hypothesis_score = "high";
    expect(incidentDetailSchema.safeParse(broken).success).toBe(false);
  });

  it("tolerates a field the backend adds later", () => {
    const grown = structuredClone(incidents) as { items: Record<string, unknown>[] };
    grown.items[0]!.some_new_field = "added in a later backend version";
    expect(incidentListSchema.safeParse(grown).success).toBe(true);
  });

  it("accepts an incident with nothing built yet", () => {
    const bare = {
      ...structuredClone(detail),
      scope: null,
      correlation: null,
      evidence: [],
      evidence_pointers: null,
      snapshot: null,
    };
    expect(incidentDetailSchema.safeParse(bare).success).toBe(true);
  });
});

// The AI-mode fixtures are the backend's own response builder run over an AI-diagnosed and a fallback
// incident (see fixtures/README.md): the diagnosis and the incident memory as the wire carries them.
describe("the schemas accept the diagnosis and the incident memory (ADR-010, ADR-011)", () => {
  it("parses an older backend without the new fields", () => {
    const parsed = incidentDetailSchema.parse(detail);
    expect(parsed.effective_diagnosis).toBeUndefined();
    expect(parsed.seen_before).toBeUndefined();
    const items = incidentListSchema.parse(incidents).items;
    expect(items.every((item) => item.diagnosis_state === undefined)).toBe(true);
    expect(items.every((item) => item.diagnosis_label === undefined)).toBe(true);
  });

  it("parses an AI diagnosis with its model, its rationale and the past cases it was shown", () => {
    const parsed = incidentDetailSchema.parse(aiDetail);
    expect(parsed.summary).toMatchObject({
      diagnosis_state: "diagnosed",
      diagnosis_category: "memory_exhaustion",
      diagnosis_source: "ai",
      diagnosis_label: "AI diagnosis",
    });
    expect(parsed.effective_diagnosis).toMatchObject({
      state: "diagnosed",
      source: "ai",
      label: "AI diagnosis",
      category: "memory_exhaustion",
      model: "lovable-gateway:google/gemini-3.8-flash",
      confidence: 0.85,
      grounded: true,
      fallback_reason: null,
    });
    expect(parsed.effective_diagnosis?.explanation).toMatch(/OOM kills/);
    expect(parsed.effective_diagnosis?.similar_cases).toHaveLength(1);
  });

  it("parses a rules fallback with its reason and no explanation of the rules' own", () => {
    const parsed = incidentDetailSchema.parse(fallbackDetail);
    expect(parsed.effective_diagnosis).toMatchObject({
      state: "diagnosed",
      source: "rules",
      label: "rules (AI unavailable)",
      fallback_reason: "timeout",
      explanation: null,
      model: null,
    });
  });

  it("parses what the incident memory recalls, and an empty history as an empty history", () => {
    const seen = incidentDetailSchema.parse(aiDetail).seen_before!;
    expect(seen).toMatchObject({ occurrences: 7, attempts: 7, average_seconds_to_resolve: 180 });
    expect(seen.actions).toEqual([{ action: "restart_pod", verified: 7, not_verified: 0 }]);
    expect(seen.recent_cases).toHaveLength(3);
    expect(seen.recent_cases[0]).toMatchObject({ outcome: "verified", action: "restart_pod" });
    const none = incidentDetailSchema.parse(fallbackDetail).seen_before!;
    expect(none).toMatchObject({ occurrences: 0, attempts: 0, unavailable: null });
  });

  it("refuses a diagnosis state or source the contract does not define", () => {
    const state = structuredClone(aiDetail) as { effective_diagnosis: Record<string, unknown> };
    state.effective_diagnosis.state = "decided";
    expect(incidentDetailSchema.safeParse(state).success).toBe(false);
    const source = structuredClone(aiDetail) as { summary: Record<string, unknown> };
    source.summary.diagnosis_source = "hybrid";
    expect(incidentDetailSchema.safeParse(source).success).toBe(false);
  });
});

// The two incident-metrics fixtures are the backend's own code run against the live cluster's Prometheus for
// two real incidents (a memory-exhaustion fault and a failed rollout), recorded 2026-10-27. Nothing in them is
// hand-written.
describe("the schema for an incident's own metrics", () => {
  const NAMES = [
    "memory_ratio",
    "cpu_usage_ratio",
    "cpu_throttled_pct",
    "replicas_unavailable",
    "container_restarts",
  ];

  it("parses a recorded response with all five series, in order", () => {
    const parsed = incidentMetricsSchema.parse(metricsMemory);
    expect(parsed.series.map((s) => s.name)).toEqual(NAMES);
    expect(parsed.unavailable).toEqual([]);
    expect(parsed.step_seconds).toBeGreaterThan(0);
    // The memory incident really did reach about 89.5% of its limit.
    const memory = parsed.series[0]!.points.map((p) => p.value);
    expect(Math.max(...memory)).toBeCloseTo(89.5, 1);
  });

  it("shows the failed rollout: replicas unavailable reaches one", () => {
    const parsed = incidentMetricsSchema.parse(metricsFailedDeployment);
    const unavailable = parsed.series.find((s) => s.name === "replicas_unavailable")!;
    expect(Math.max(...unavailable.points.map((p) => p.value))).toBe(1);
  });

  it("accepts a response where nothing could be read, naming each series", () => {
    const empty = { ...structuredClone(metricsMemory), series: [], unavailable: NAMES };
    const parsed = incidentMetricsSchema.parse(empty);
    expect(parsed.series).toEqual([]);
    expect(parsed.unavailable).toEqual(NAMES);
  });

  it("refuses a unit it does not know, a non-numeric value and a missing series list", () => {
    const unit = structuredClone(metricsMemory) as { series: Record<string, unknown>[] };
    unit.series[0]!.unit = "furlongs";
    expect(incidentMetricsSchema.safeParse(unit).success).toBe(false);
    const value = structuredClone(metricsMemory) as {
      series: { points: Record<string, unknown>[] }[];
    };
    value.series[0]!.points[0]!.value = "high";
    expect(incidentMetricsSchema.safeParse(value).success).toBe(false);
    const missing = structuredClone(metricsMemory) as Record<string, unknown>;
    delete missing.series;
    expect(incidentMetricsSchema.safeParse(missing).success).toBe(false);
  });

  it("tolerates a field the backend adds later", () => {
    const grown = { ...structuredClone(metricsMemory), added_later: true };
    expect(incidentMetricsSchema.safeParse(grown).success).toBe(true);
  });
});

// infrastructure.json and metrics-resources.json are real responses from the backend's two
// Prometheus-backed endpoints, recorded from the running cluster.
describe("the telemetry schemas accept what the real backend returns", () => {
  it("parses the infrastructure response: nodes, cluster health and topology", () => {
    const parsed = infrastructureSchema.parse(infrastructure);
    expect(parsed.namespace).toBe("demo");
    expect(parsed.nodes).toHaveLength(3);
    expect(parsed.kube?.pods.running).toBeGreaterThan(0);
    expect(parsed.topology?.nodes.some((n) => n.kind === "workload")).toBe(true);
    expect(parsed.topology?.edges.length).toBeGreaterThan(0);
    expect(parsed.unavailable).toEqual([]);
  });

  it("parses the resource metrics: a series per node, and the network", () => {
    const parsed = resourceMetricsSchema.parse(metrics);
    expect(parsed.cpu?.nodes).toHaveLength(3);
    expect(parsed.cpu?.points.length).toBeGreaterThan(1);
    // every point has a value for every node
    for (const point of parsed.cpu?.points ?? []) {
      expect(Object.keys(point.values).sort()).toEqual([...(parsed.cpu?.nodes ?? [])].sort());
    }
    expect(parsed.network?.length).toBeGreaterThan(1);
    expect(parsed.unavailable).toEqual([]);
  });

  it("accepts a response where Prometheus could not be read: those parts are null, and named", () => {
    const blind = {
      ...structuredClone(infrastructure),
      cluster_name: null,
      nodes: null,
      kube: null,
      topology: null,
      unavailable: ["nodes", "kube", "topology"],
    };
    expect(infrastructureSchema.safeParse(blind).success).toBe(true);
    const noSeries = {
      ...structuredClone(metrics),
      cpu: null,
      memory: null,
      network: null,
      unavailable: ["cpu", "memory", "network"],
    };
    expect(resourceMetricsSchema.safeParse(noSeries).success).toBe(true);
  });

  it("refuses a status the contract does not define", () => {
    const broken = structuredClone(infrastructure) as {
      topology: { nodes: Record<string, unknown>[] };
    };
    broken.topology.nodes[0]!.status = "ok";
    expect(infrastructureSchema.safeParse(broken).success).toBe(false);
  });

  it("refuses a part that is neither data nor null, so a missing reading is never read as zero", () => {
    const noKube = structuredClone(infrastructure) as Record<string, unknown>;
    noKube.kube = {};
    expect(infrastructureSchema.safeParse(noKube).success).toBe(false);
    const emptyCpu = structuredClone(metrics) as Record<string, unknown>;
    emptyCpu.cpu = [];
    expect(resourceMetricsSchema.safeParse(emptyCpu).success).toBe(false);
  });

  it("refuses a value that is not a number", () => {
    const broken = structuredClone(metrics) as {
      cpu: { points: { values: Record<string, unknown> }[] };
    };
    broken.cpu.points[0]!.values[Object.keys(broken.cpu.points[0]!.values)[0]!] = "15";
    expect(resourceMetricsSchema.safeParse(broken).success).toBe(false);
  });

  it("tolerates a field the backend adds later", () => {
    const grown = { ...structuredClone(infrastructure), added_later: true };
    expect(infrastructureSchema.safeParse(grown).success).toBe(true);
  });
});
