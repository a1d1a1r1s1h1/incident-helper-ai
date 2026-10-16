import { describe, expect, it } from "vitest";
import detail from "./fixtures/incident-detail.json";
import events from "./fixtures/incident-events.json";
import infrastructure from "./fixtures/infrastructure.json";
import incidents from "./fixtures/incidents.json";
import metrics from "./fixtures/metrics-resources.json";
import status from "./fixtures/status.json";
import {
  incidentDetailSchema,
  incidentEventListSchema,
  incidentListSchema,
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
