import { describe, expect, it } from "vitest";
import detailJson from "./fixtures/incident-detail.json";
import eventsJson from "./fixtures/incident-events.json";
import type { GraphNode, PipelineGraph } from "./contracts";
import { toIncidentDetail } from "./mappers";
import { buildPipelineGraph, graphSourceOf, type GraphSource } from "./pipeline-graph";
import { incidentDetailSchema, incidentEventListSchema } from "./schemas";

// The recorded detail is a REAL backend response; the graph is checked against it, not against
// hand-written guesses. The variations below change one field of it at a time.
const detail = incidentDetailSchema.parse(detailJson);
const events = incidentEventListSchema.parse(eventsJson);
const source = graphSourceOf(detail);
const graph = buildPipelineGraph(source);

const node = (g: PipelineGraph, id: string): GraphNode => {
  const found = g.nodes.find((n) => n.id === id);
  if (!found) throw new Error(`no node ${id}`);
  return found;
};
const withSource = (change: Partial<GraphSource>) => buildPipelineGraph({ ...source, ...change });

const REMEDIATION = ["remediation_plan", "policy_check", "approval", "execute", "verify"];
const TELEMETRY = ["metrics", "logs", "traces", "k8s_events", "deploy_history"];

describe("the investigation graph of a real incident", () => {
  it("has every stage of the pipeline once, joined by wires that only join stages", () => {
    expect(graph.nodes).toHaveLength(18);
    const ids = graph.nodes.map((n) => n.id);
    expect(new Set(ids).size).toBe(18);
    expect(graph.edges).toHaveLength(22);
    for (const edge of graph.edges) {
      expect(ids).toContain(edge.from);
      expect(ids).toContain(edge.to);
    }
  });

  it("flows left to right: a wire never goes back to an earlier column", () => {
    for (const edge of graph.edges) {
      expect(node(graph, edge.from).column).toBeLessThan(node(graph, edge.to).column);
    }
  });

  it("shows the alert and the scope with this incident's own fields", () => {
    expect(node(graph, "alert_trigger")).toMatchObject({
      status: "complete",
      lines: [detail.summary.failure_family, detail.summary.fingerprint],
    });
    expect(node(graph, "incident_scope").lines).toEqual([
      `pod ${detail.scope!.pod}`,
      `node ${detail.scope!.node}`,
      `upstream: ${detail.scope!.upstream_services.join(", ")}`,
      "downstream: none",
    ]);
  });

  it("counts what each telemetry source really returned", () => {
    const pointers = detail.evidence_pointers as Record<string, unknown[]>;
    expect(node(graph, "metrics").lines[0]).toBe(
      `${Object.keys(pointers.prometheus_queries as object).length} Prometheus queries`,
    );
    expect(node(graph, "traces").lines[0]).toBe(`${pointers.trace_ids!.length} traces sampled`);
    expect(node(graph, "k8s_events").lines[0]).toBe(
      `${pointers.k8s_event_ids!.length} resource rows`,
    );
    expect(node(graph, "logs")).toMatchObject({
      status: "complete",
      lines: ["Loki range query", "2 pods in scope"],
    });
    for (const id of TELEMETRY) expect(node(graph, id).status).toBe("complete");
  });

  it("reports the context, the scoring and the ranked hypotheses from the correlation", () => {
    expect(node(graph, "context_builder").lines).toEqual([
      `${detail.evidence.length} features extracted`,
      `${detail.summary.enrichment_ticks} enrichment ticks`,
    ]);
    const correlation = detail.correlation!;
    expect(node(graph, "correlation").lines).toEqual([
      `${correlation.hypotheses.length} categories scored`,
      `pipeline v${correlation.correlation_version}`,
      `threshold ${correlation.abstain_threshold}`,
    ]);
    expect(node(graph, "hypotheses").lines).toEqual([
      "Memory exhaustion 0.69",
      "Dependency outage 0.45",
      "Cpu throttling 0.21",
      "Network latency 0.00",
    ]);
  });

  it("names the diagnosis the backend reached, as rules only", () => {
    expect(node(graph, "diagnosis")).toMatchObject({
      status: "complete",
      lines: ["Memory exhaustion", "score 0.6941", "rules only - no LLM involved"],
    });
  });

  it("marks retrieval and the LLM as not wired, never as pending", () => {
    for (const id of ["rag", "llm_reasoning"]) {
      expect(node(graph, id).status).toBe("unavailable");
    }
    expect(node(graph, "llm_reasoning").lines.join(" ")).toMatch(/no confidence computed/);
  });

  it("marks every remediation stage unavailable: the read-only API cannot show them", () => {
    for (const id of REMEDIATION) {
      expect(node(graph, id)).toMatchObject({
        status: "unavailable",
        lines: ["not exposed by the read-only API"],
      });
    }
  });

  it("points at the furthest stage that produced something, and at only one", () => {
    expect(graph.nodes.filter((n) => n.current).map((n) => n.id)).toEqual(["diagnosis"]);
  });

  it("is what the incident view carries", () => {
    const view = toIncidentDetail(detail, events);
    expect(view.graph).toEqual(graph);
  });
});

describe("an incident that has not got that far", () => {
  it("waits, rather than showing telemetry, when no context was built", () => {
    const early = withSource({ featureCount: 0, correlation: null });
    for (const id of TELEMETRY) {
      expect(node(early, id)).toMatchObject({
        status: "pending",
        lines: ["waiting for context build"],
      });
    }
    expect(node(early, "context_builder").status).toBe("pending");
    expect(node(early, "correlation").status).toBe("pending");
    expect(node(early, "hypotheses").status).toBe("pending");
    expect(node(early, "diagnosis")).toMatchObject({
      status: "pending",
      lines: ["no conclusion yet"],
    });
    expect(early.nodes.filter((n) => n.current).map((n) => n.id)).toEqual(["incident_scope"]);
  });

  it("says the scope is not resolved yet instead of inventing one", () => {
    const unscoped = withSource({ scope: null });
    expect(node(unscoped, "incident_scope")).toMatchObject({
      status: "pending",
      lines: ["not yet resolved"],
    });
  });

  it("treats evidence pointers that were never recorded as 'waiting', not as zero results", () => {
    const unrecorded = withSource({ sources: null });
    for (const id of TELEMETRY) expect(node(unrecorded, id).status).toBe("pending");
  });

  it("calls a source that returned nothing empty, not complete", () => {
    const quiet = withSource({
      sources: { metricQueries: 0, pods: 0, hasLogs: false, traces: 0, k8sEvents: 0 },
    });
    for (const id of TELEMETRY) expect(node(quiet, id).status).toBe("empty");
    expect(node(quiet, "logs").lines[0]).toBe("no log query recorded");
  });
});

describe("an incident the backend declined to diagnose", () => {
  const abstained = withSource({
    correlation: { ...source.correlation!, topCategory: null, topScore: 0.2061 },
  });

  it("shows an abstention as its own outcome, not as a failure and not as the top guess", () => {
    expect(node(abstained, "diagnosis")).toMatchObject({
      status: "abstained",
      lines: ["abstained - evidence below threshold", "top score 0.2061"],
    });
    expect(abstained.nodes.filter((n) => n.current).map((n) => n.id)).toEqual(["diagnosis"]);
  });
});

describe("no variation can make the graph claim work that did not happen", () => {
  const variations: Record<string, PipelineGraph> = {
    recorded: graph,
    "no context": withSource({ featureCount: 0, correlation: null }),
    "no scope": withSource({ scope: null }),
    "no pointers": withSource({ sources: null }),
    abstained: withSource({ correlation: { ...source.correlation!, topCategory: null } }),
    bare: buildPipelineGraph({
      family: null,
      fingerprint: "",
      scope: null,
      featureCount: null,
      enrichmentTicks: 0,
      sources: null,
      correlation: null,
    }),
  };

  for (const [name, g] of Object.entries(variations)) {
    it(`${name}: remediation, retrieval and the LLM are always unavailable`, () => {
      for (const id of [...REMEDIATION, "rag", "llm_reasoning"]) {
        expect(node(g, id).status, id).toBe("unavailable");
      }
    });

    it(`${name}: has exactly one current stage, and it is one that produced something`, () => {
      const current = g.nodes.filter((n) => n.current);
      expect(current).toHaveLength(1);
      // (a bare incident has produced only its alert)
      expect(["complete", "abstained"]).toContain(current[0]!.status);
    });
  }

  it("never shows a score for a stage that did not compute one", () => {
    const text = variations["no context"]!.nodes.flatMap((n) => n.lines).join("\n");
    expect(text).not.toMatch(/score \d/);
    expect(text).not.toMatch(/\d\.\d\d/);
  });
});

describe("reading the incident's evidence pointers", () => {
  const withPointers = (pointers: Record<string, unknown> | null) =>
    graphSourceOf({ ...detail, evidence_pointers: pointers as never });

  it("treats a missing pointer set as unrecorded", () => {
    expect(withPointers(null).sources).toBeNull();
  });

  it("counts arrays and objects, and ignores anything that is neither", () => {
    expect(
      withPointers({
        prometheus_queries: { a: "q", b: "q" },
        pods: ["p"],
        loki_query: "",
        trace_ids: "not a list",
        k8s_event_ids: null,
      }).sources,
    ).toEqual({ metricQueries: 2, pods: 1, hasLogs: false, traces: 0, k8sEvents: 0 });
  });
});
