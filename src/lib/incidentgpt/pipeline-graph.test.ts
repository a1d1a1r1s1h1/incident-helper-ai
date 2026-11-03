import { describe, expect, it } from "vitest";
import detailJson from "./fixtures/incident-detail.json";
import legacyRunDetailJson from "./fixtures/incident-detail-legacy-run.json";
import aiDetailJson from "./fixtures/incident-detail-ai.json";
import fallbackDetailJson from "./fixtures/incident-detail-fallback.json";
import eventsJson from "./fixtures/incident-events.json";
import type { DiagnosisView, GraphNode, PipelineGraph } from "./contracts";
import { toIncidentDetail } from "./mappers";
import {
  REACHED,
  buildPipelineGraph,
  graphSourceOf,
  wireIsLive,
  type GraphSource,
  type RemediationStage,
} from "./pipeline-graph";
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

  it("marks retrieval and the LLM as not wired, never as pending, for a backend that says nothing about the AI", () => {
    // The recorded response predates ADR-010: it reports no `effective_diagnosis`, and for that backend
    // retrieval and the LLM really were built and not wired in.
    expect(source.diagnosis).toBeFalsy();
    for (const id of ["rag", "llm_reasoning"]) {
      expect(node(graph, id).status).toBe("unavailable");
    }
    expect(node(graph, "rag").lines).toEqual(["retrieval built, not wired into the live pipeline"]);
    expect(node(graph, "llm_reasoning").lines.join(" ")).toMatch(/no confidence computed/);
  });

  it("marks every remediation stage unavailable when the backend does not report them", () => {
    // The recorded response predates the remediation-state field.
    expect(detail.remediation).toBeUndefined();
    for (const id of REMEDIATION) {
      expect(node(graph, id)).toMatchObject({
        status: "unavailable",
        lines: ["not reported by this backend"],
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

describe("retrieval and the LLM when the AI left no run for this incident", () => {
  const diagnosisOf = (change: Partial<DiagnosisView>): DiagnosisView => ({
    state: "diagnosed",
    source: "rules",
    label: "rules",
    category: "memory_exhaustion",
    proposedCause: null,
    explanation: null,
    confidence: null,
    model: null,
    grounded: null,
    fallbackReason: null,
    similarCases: [],
    casesUnavailable: null,
    generatedAt: null,
    ...change,
  });
  const both = (g: PipelineGraph) => ["rag", "llm_reasoning"].map((id) => node(g, id));
  // A backend that reports who diagnosed has both wired: it must never say they are switched off.
  const switchedOff = /not enabled|not wired|no confidence computed/;

  it.each([
    ["not_run", "rules (AI did not run)", "the AI did not run for this incident"],
    ["timeout", "rules (AI unavailable)", "the AI did not answer in time"],
    ["ai_failed", "rules (AI unavailable)", "the AI call failed"],
    ["ungrounded", "rules (AI answer ungrounded)", "the AI's answer was not used"],
  ] as const)(
    "says why for a fallback of %s, and never that it is switched off",
    (reason, label, line) => {
      const g = withSource({ diagnosis: diagnosisOf({ label, fallbackReason: reason }) });
      for (const n of both(g)) {
        expect(n).toMatchObject({ status: "unavailable", lines: [line] });
        expect(n.lines.join(" ")).not.toMatch(switchedOff);
      }
    },
  );

  it("shows the AI as working while it is, in the backend's own words", () => {
    const reasoning = withSource({
      diagnosis: diagnosisOf({
        state: "pending",
        source: "ai",
        label: "the AI is reasoning",
        category: null,
      }),
    });
    for (const n of both(reasoning)) {
      expect(n).toMatchObject({ status: "pending", lines: ["the AI is reasoning"] });
    }
    const early = withSource({
      diagnosis: diagnosisOf({ state: "pending", label: "gathering evidence", category: null }),
    });
    for (const n of both(early)) {
      expect(n).toMatchObject({ status: "pending", lines: ["gathering evidence"] });
    }
  });

  it("keeps the old text in rules mode, where the AI really is not enabled", () => {
    // No fallback reason and not the AI's: rules mode. Pending in rules mode is labelled just "rules",
    // which says nothing about what these stages are waiting for.
    for (const diagnosis of [
      diagnosisOf({}),
      diagnosisOf({ state: "pending", label: "rules", category: null }),
    ]) {
      const [rag, llm] = both(withSource({ diagnosis }));
      expect(rag).toMatchObject({
        status: "unavailable",
        lines: ["retrieval built, not wired into the live pipeline"],
      });
      expect(llm).toMatchObject({
        status: "unavailable",
        lines: ["LLM reasoning not enabled - no confidence computed"],
      });
    }
  });

  it("is never the stage the incident got to", () => {
    for (const diagnosis of [
      diagnosisOf({ fallbackReason: "not_run", label: "rules (AI did not run)" }),
      diagnosisOf({ state: "pending", source: "ai", label: "the AI is reasoning" }),
    ]) {
      expect(both(withSource({ diagnosis })).some((n) => n.current)).toBe(false);
    }
  });

  it("is overruled by a recorded run, which is drawn from its own fields", () => {
    const run = graphSourceOf(incidentDetailSchema.parse(legacyRunDetailJson));
    expect(run.reasoningRun).toBeTruthy();
    const g = buildPipelineGraph({
      ...run,
      diagnosis: diagnosisOf({ fallbackReason: "timeout", label: "rules (AI unavailable)" }),
    });
    for (const n of both(g)) {
      expect(n.lines).not.toContain("the AI did not answer in time");
    }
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
    it(`${name}: retrieval and the LLM are always unavailable, and so is remediation the backend did not report`, () => {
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

describe("remediation as the backend reports it (read-only)", () => {
  const stage = (status: RemediationStage["status"], ...lines: string[]): RemediationStage => ({
    status,
    lines,
  });
  // What the backend console says about a freshly diagnosed incident nobody has acted on.
  const untouched = {
    plan: stage("complete", "restart_pod -> payment", "risk LOW"),
    policy: stage("complete", "allowed - awaiting human approval", "risk LOW"),
    approval: stage("pending", "awaiting a human decision"),
    execution: stage("pending", "nothing approved yet"),
    verification: stage("pending", "nothing executed yet"),
  };
  const withRemediation = (remediation: GraphSource["remediation"]) => withSource({ remediation });
  const current = (g: PipelineGraph) => g.nodes.filter((n) => n.current).map((n) => n.id);

  it("shows what the backend reported for each stage, word for word", () => {
    const g = withRemediation(untouched);
    expect(node(g, "remediation_plan")).toMatchObject({
      status: "complete",
      lines: ["restart_pod -> payment", "risk LOW"],
    });
    expect(node(g, "policy_check")).toMatchObject({
      status: "complete",
      lines: ["allowed - awaiting human approval", "risk LOW"],
    });
    for (const id of ["approval", "execute", "verify"]) {
      expect(node(g, id).status, id).toBe("pending");
    }
    // Retrieval and the LLM stay unavailable: only remediation was reported.
    expect(node(g, "rag").status).toBe("unavailable");
    expect(node(g, "llm_reasoning").status).toBe("unavailable");
  });

  it("marks the incident as having got to the policy check, not to a stage nobody ran", () => {
    expect(current(withRemediation(untouched))).toEqual(["policy_check"]);
  });

  it("follows a plan that was approved, executed and verified to the end", () => {
    const g = withRemediation({
      ...untouched,
      approval: stage("complete", "approved by operator"),
      execution: stage("complete", "restart_pod applied to payment-abc"),
      verification: stage("complete", "trigger signal recovered", "no new critical alerts"),
    });
    for (const id of ["remediation_plan", "policy_check", "approval", "execute", "verify"]) {
      expect(node(g, id).status, id).toBe("complete");
    }
    expect(current(g)).toEqual(["verify"]);
  });

  it("shows a rejection, a policy denial and a failed execution as outcomes that happened", () => {
    const rejected = withRemediation({
      ...untouched,
      approval: stage("rejected", "rejected by sam"),
    });
    expect(node(rejected, "approval")).toMatchObject({
      status: "rejected",
      lines: ["rejected by sam"],
    });
    expect(current(rejected)).toEqual(["approval"]);

    const denied = withRemediation({
      ...untouched,
      policy: stage("denied", "rate limit reached: 3 remediation attempt(s)"),
    });
    expect(node(denied, "policy_check").status).toBe("denied");
    expect(current(denied)).toEqual(["policy_check"]);

    const failed = withRemediation({
      ...untouched,
      approval: stage("complete", "approved by operator"),
      execution: stage("failed", "forbidden: pods/delete"),
    });
    expect(node(failed, "execute")).toMatchObject({
      status: "failed",
      lines: ["forbidden: pods/delete"],
    });
    expect(current(failed)).toEqual(["execute"]);
  });

  it("shows a category with no automated action as abstained, not as pending", () => {
    const g = withRemediation({
      ...untouched,
      plan: stage("abstained", "no automated action for this category"),
      policy: stage("pending", "nothing to check yet"),
    });
    expect(node(g, "remediation_plan").status).toBe("abstained");
    expect(node(g, "policy_check").status).toBe("pending");
  });

  it("counts a refusal, a rejection and a failure as stages that were reached", () => {
    for (const status of ["complete", "abstained", "denied", "rejected", "failed"] as const) {
      expect(REACHED).toContain(status);
    }
    for (const status of ["pending", "empty", "unavailable"] as const) {
      expect(REACHED).not.toContain(status);
    }
  });

  it("leaves the five stages unavailable when the backend reports nothing, even for null", () => {
    for (const remediation of [undefined, null]) {
      const g = withRemediation(remediation);
      for (const id of REMEDIATION) {
        expect(node(g, id).status, id).toBe("unavailable");
      }
    }
  });

  it("reads the stages from an API response", () => {
    const parsed = incidentDetailSchema.parse({
      ...detailJson,
      remediation: {
        plan: untouched.plan,
        policy: untouched.policy,
        approval: untouched.approval,
        execution: untouched.execution,
        verification: untouched.verification,
      },
    });
    expect(graphSourceOf(parsed).remediation).toEqual(untouched);
    expect(node(buildPipelineGraph(graphSourceOf(parsed)), "remediation_plan").status).toBe(
      "complete",
    );
  });

  it("rejects a stage status it does not know, rather than drawing it", () => {
    expect(
      incidentDetailSchema.safeParse({
        ...detailJson,
        remediation: { ...untouched, plan: { status: "running", lines: [] } },
      }).success,
    ).toBe(false);
  });
});

describe("an AI run whose answer was not used as the diagnosis", () => {
  const run = {
    mode: "ai",
    configuration: "full",
    generated_at: "2026-10-21T21:00:00+00:00",
    duration_seconds: 31.4,
    provider: "ollama",
    model: "qwen2.5:7b-instruct",
    prompt_version: "1.0",
    decision: "confirm_candidate",
    selected_hypothesis: "memory_exhaustion",
    alternative_hypothesis: "cpu_throttling",
    reasoning_confidence: 0.85,
    needs_more_data: false,
    rationale: "Repeated OOM kills on the payment container.",
    supporting_evidence: ["k8s_resource_event:2508"],
    contradictory_evidence: [],
    grounded: true,
    grounding_problems: [],
    evidence_calls: 1,
    retrieval: {
      enabled: true,
      error: false,
      categories: ["memory_exhaustion"],
      chunk_ids: ["memory_exhaustion#0", "memory_exhaustion#1"],
      knowledge_versions: ["1.0"],
    },
  };
  const parsedWith = (change: Record<string, unknown> = {}) =>
    incidentDetailSchema.parse({ ...detailJson, reasoning_run: { ...run, ...change } });
  const graphWith = (change: Record<string, unknown> = {}) =>
    buildPipelineGraph(graphSourceOf(parsedWith(change)));
  const NOTE = "answer not used as the diagnosis";

  it("lights retrieval and the LLM from the run, and labels both as not used", () => {
    const g = graphWith();
    expect(node(g, "rag")).toMatchObject({
      status: "complete",
      notUsed: true,
      lines: ["2 runbook chunks", "knowledge 1.0", NOTE],
    });
    expect(node(g, "llm_reasoning")).toMatchObject({
      status: "complete",
      notUsed: true,
      lines: [
        "selected Memory exhaustion (0.85)",
        "citations grounded",
        "ollama:qwen2.5:7b-instruct",
        NOTE,
      ],
    });
  });

  it("leaves the diagnosis and every other stage exactly as they were", () => {
    const g = graphWith({ selected_hypothesis: "cpu_throttling" });
    for (const n of g.nodes) {
      if (n.id === "rag" || n.id === "llm_reasoning") continue;
      expect(n, n.id).toEqual(node(graph, n.id));
    }
    expect(node(g, "diagnosis").lines).toContain("rules only - no LLM involved");
  });

  it("never draws the wire out of a not-used stage into the diagnosis as live", () => {
    const g = graphWith();
    const live = (from: string, to: string) => wireIsLive(node(g, from), node(g, to));
    expect(live("llm_reasoning", "diagnosis")).toBe(false);
    // Inside the not-used branch evidence did flow.
    expect(live("hypotheses", "rag")).toBe(true);
    expect(live("hypotheses", "llm_reasoning")).toBe(true);
    expect(live("rag", "llm_reasoning")).toBe(true);
    // And the rules' own wires are unchanged.
    expect(live("correlation", "hypotheses")).toBe(true);
  });

  it("never makes a not-used stage the current one", () => {
    expect(
      graphWith()
        .nodes.filter((n) => n.current)
        .map((n) => n.id),
    ).toEqual(["diagnosis"]);
    // Even if a run arrived for an incident that has no correlation, the incident did not get as
    // far as the model.
    const stray = buildPipelineGraph({
      ...graphSourceOf(parsedWith()),
      correlation: null,
      featureCount: 0,
    });
    expect(node(stray, "llm_reasoning").status).toBe("complete");
    expect(stray.nodes.filter((n) => n.current).map((n) => n.id)).toEqual(["incident_scope"]);
  });

  it("shows an abstention, an ungrounded answer and a missing check as what they are", () => {
    expect(node(graphWith({ decision: "abstain" }), "llm_reasoning")).toMatchObject({
      status: "abstained",
      lines: ["abstained", "ollama:qwen2.5:7b-instruct", NOTE],
    });
    expect(node(graphWith({ grounded: false }), "llm_reasoning").lines).toContain(
      "grounding check failed",
    );
    expect(node(graphWith({ grounded: null }), "llm_reasoning").lines).toContain(
      "grounding not reported",
    );
  });

  it("does not call retrieval complete when it failed, found nothing, or never ran", () => {
    const failed = { ...run.retrieval, error: true, chunk_ids: [] };
    const empty = { ...run.retrieval, chunk_ids: [], knowledge_versions: [] };
    const off = { ...run.retrieval, enabled: false, chunk_ids: [] };
    expect(node(graphWith({ retrieval: failed }), "rag").status).toBe("failed");
    expect(node(graphWith({ retrieval: empty }), "rag").status).toBe("empty");
    expect(node(graphWith({ retrieval: off }), "rag").status).toBe("unavailable");
    expect(node(graphWith({ retrieval: null }), "rag").status).toBe("unavailable");
  });

  it("is not enabled when no run was recorded, whether null or absent", () => {
    for (const reasoningRun of [undefined, null]) {
      const g = withSource({ reasoningRun });
      for (const id of ["rag", "llm_reasoning"]) {
        expect(node(g, id).status, id).toBe("unavailable");
        expect(node(g, id).notUsed, id).toBeUndefined();
      }
    }
  });

  it("carries the run on the incident view, next to what the rules concluded", () => {
    const view = toIncidentDetail(parsedWith(), events);
    expect(view.reasoningRun).toMatchObject({
      provider: "ollama",
      model: "qwen2.5:7b-instruct",
      selectedHypothesis: "memory_exhaustion",
      rulesCategory: "memory_exhaustion",
      agreesWithRules: true,
      grounded: true,
      retrieval: { chunks: 2, knowledgeVersions: ["1.0"] },
    });
    // It is not the diagnosis.
    expect(view.aiExplanation).toBeNull();
    expect(toIncidentDetail(detail, events).reasoningRun).toBeNull();
  });

  it("says whether the LLM agreed with the rules, and says nothing when one side named no cause", () => {
    const agrees = (change: Record<string, unknown>) =>
      toIncidentDetail(parsedWith(change), events).reasoningRun?.agreesWithRules;
    expect(agrees({ selected_hypothesis: "cpu_throttling" })).toBe(false);
    expect(agrees({ decision: "abstain", selected_hypothesis: null })).toBeNull();
    expect(agrees({ selected_hypothesis: null })).toBeNull();
  });

  it("reads a run from the API under its new name or its old one, and rejects one that is not a run", () => {
    expect(incidentDetailSchema.safeParse({ ...detailJson, reasoning_run: run }).success).toBe(
      true,
    );
    // Until every backend sends `reasoning_run`, the same run still arrives as `shadow`.
    expect(incidentDetailSchema.safeParse({ ...detailJson, shadow: run }).success).toBe(true);
    expect(incidentDetailSchema.safeParse({ ...detailJson, reasoning_run: null }).success).toBe(
      true,
    );
    expect(
      incidentDetailSchema.safeParse({ ...detailJson, reasoning_run: { ...run, mode: "live" } })
        .success,
    ).toBe(false);
    expect(
      incidentDetailSchema.safeParse({ ...detailJson, reasoning_run: { ...run, grounded: "yes" } })
        .success,
    ).toBe(false);
  });

  it("reads the run from either key, preferring the new one", () => {
    const both = toIncidentDetail(
      incidentDetailSchema.parse({
        ...detailJson,
        reasoning_run: { ...run, model: "new" },
        shadow: { ...run, model: "old" },
      }),
      events,
    );
    expect(both.reasoningRun?.model).toBe("new");
    const legacy = toIncidentDetail(
      incidentDetailSchema.parse({ ...detailJson, shadow: run }),
      events,
    );
    expect(legacy.reasoningRun?.provider).toBe(run.provider);
  });
});

// Recorded from the deployed backend on 2026-10-22: the TRIAL-0105 rehearsal incident, reasoned
// about by qwen2.5:7b-instruct (then in the worker's shadow mode, since removed), recorded under the old key,
// `shadow`. A real model answer, not a hand-built one.
describe("a real reasoning run recorded under its old name, from the deployed backend", () => {
  const real = incidentDetailSchema.parse(legacyRunDetailJson);
  const g = buildPipelineGraph(graphSourceOf(real));

  it("is accepted by the response schema, with the diagnosis still null", () => {
    expect(real.shadow?.mode).toBe("shadow");
    expect(real.diagnosis).toBeNull();
    expect(real.correlation?.top_category).toBe("memory_exhaustion");
  });

  it("lights retrieval and the LLM from what the model really recorded", () => {
    expect(node(g, "rag")).toMatchObject({ status: "complete", notUsed: true });
    expect(node(g, "rag").lines.slice(0, 2)).toEqual(["6 runbook chunks", "knowledge 2026.09.1"]);
    expect(node(g, "llm_reasoning")).toMatchObject({ status: "complete", notUsed: true });
    expect(node(g, "llm_reasoning").lines).toEqual([
      "selected Memory exhaustion (0.80)",
      "grounding check failed",
      "ollama:qwen2.5:7b-instruct",
      "answer not used as the diagnosis",
    ]);
  });

  it("explains the failed check by what the model left out, not by its citations", () => {
    expect(real.shadow?.grounding_problems).toEqual([
      "omitted required field(s): alternative_hypothesis, needs_more_data",
    ]);
    const known = real.evidence.flatMap((e) => e.evidence_refs);
    for (const ref of real.shadow?.supporting_evidence ?? []) expect(known).toContain(ref);
  });

  it("agrees with the rules on the cause and leaves the rules' diagnosis alone", () => {
    expect(toIncidentDetail(real, events).reasoningRun?.agreesWithRules).toBe(true);
    expect(node(g, "diagnosis").lines).toContain("rules only - no LLM involved");
    expect(g.nodes.filter((n) => n.current).map((n) => n.id)).not.toContain("llm_reasoning");
  });
});

// The AI's diagnosis (ADR-010). The expected lines are Core's own (pipeline._diagnosis_node, pinned in the
// backend's test_ai_mode_display.py), with one difference: this UI shows a category humanized, as everywhere.
describe("the diagnosis when the AI makes it", () => {
  const MODEL = "lovable-gateway:google/gemini-3.8-flash";
  const aiDetail = incidentDetailSchema.parse(aiDetailJson);
  const aiSource = graphSourceOf(aiDetail);
  const fallbackSource = graphSourceOf(incidentDetailSchema.parse(fallbackDetailJson));
  const view = (change: Partial<NonNullable<GraphSource["diagnosis"]>>) => ({
    ...aiSource.diagnosis!,
    ...change,
  });
  const diagnosisOf = (diagnosis: GraphSource["diagnosis"], base = aiSource) =>
    node(buildPipelineGraph({ ...base, diagnosis }), "diagnosis");

  it("diagnosis node lines match core exactly (AI diagnosed, abstained, proposed, pending, fallback)", () => {
    expect(node(buildPipelineGraph(aiSource), "diagnosis")).toMatchObject({
      status: "complete",
      lines: ["Memory exhaustion", "confidence 0.85", `AI diagnosis - ${MODEL}`],
    });
    expect(
      diagnosisOf(view({ state: "abstained", category: null, label: "AI abstained" })),
    ).toMatchObject({ status: "abstained", lines: ["AI abstained", MODEL] });
    expect(
      diagnosisOf(
        view({
          state: "proposed",
          category: null,
          proposedCause: "dns_failure",
          label: "AI proposes",
        }),
      ),
    ).toMatchObject({
      status: "complete",
      lines: ["proposed: dns_failure", "not in the remediation catalog", "AI proposes"],
    });
    expect(
      diagnosisOf(view({ state: "pending", category: null, label: "the AI is reasoning" })),
    ).toMatchObject({ status: "pending", lines: ["the AI is reasoning"] });
    expect(
      diagnosisOf(view({ state: "pending", category: null, label: "gathering evidence" })),
    ).toMatchObject({ status: "pending", lines: ["gathering evidence"] });
    expect(node(buildPipelineGraph(fallbackSource), "diagnosis")).toMatchObject({
      status: "complete",
      lines: ["Memory exhaustion", "score 0.7600", "rules (AI unavailable)"],
    });
    expect(
      diagnosisOf(
        { ...fallbackSource.diagnosis!, label: "rules (AI answer ungrounded)" },
        fallbackSource,
      ).lines.at(-1),
    ).toBe("rules (AI answer ungrounded)");
  });

  it("keeps the rules-only wording when the rules made the diagnosis and nothing else is said", () => {
    expect(
      diagnosisOf({ ...fallbackSource.diagnosis!, label: "rules" }, fallbackSource).lines,
    ).toEqual(["Memory exhaustion", "score 0.7600", "rules only - no LLM involved"]);
    expect(
      diagnosisOf(
        {
          ...fallbackSource.diagnosis!,
          state: "abstained",
          category: null,
          label: "rules",
        },
        fallbackSource,
      ),
    ).toMatchObject({
      status: "abstained",
      lines: ["abstained - evidence below threshold", "top score 0.7600"],
    });
  });

  it("an AI abstention is its own outcome, never the rules' top category", () => {
    const abstained = diagnosisOf(
      view({ state: "abstained", category: null, label: "AI abstained" }),
    );
    expect(abstained.status).toBe("abstained");
    expect(abstained.lines.join(" ")).not.toMatch(/memory exhaustion/i);
  });

  it("LLM wire is live when the diagnosis is the AI's", () => {
    const g = buildPipelineGraph(aiSource);
    for (const id of ["rag", "llm_reasoning"]) {
      expect(node(g, id).notUsed, id).toBeUndefined();
      expect(node(g, id).lines.at(-1), id).toBe("feeds the diagnosis");
    }
    expect(wireIsLive(node(g, "llm_reasoning"), node(g, "diagnosis"))).toBe(true);
    // The wire is live for an AI abstention too: the AI ran, and its answer is the diagnosis.
    const abstained = buildPipelineGraph({
      ...aiSource,
      diagnosis: view({ state: "abstained", category: null, label: "AI abstained" }),
    });
    expect(wireIsLive(node(abstained, "llm_reasoning"), node(abstained, "diagnosis"))).toBe(true);
  });

  it("LLM wire stays dark when the run was not used: a rules diagnosis, a fallback, or an AI still reasoning", () => {
    const rulesOnly = buildPipelineGraph({ ...source, reasoningRun: aiSource.reasoningRun });
    const fellBack = buildPipelineGraph(fallbackSource);
    const reasoning = buildPipelineGraph({
      ...aiSource,
      diagnosis: view({ state: "pending", category: null, label: "the AI is reasoning" }),
    });
    for (const g of [rulesOnly, fellBack, reasoning]) {
      expect(node(g, "llm_reasoning").notUsed).toBe(true);
      expect(node(g, "llm_reasoning").lines.at(-1)).toBe("answer not used as the diagnosis");
      expect(wireIsLive(node(g, "llm_reasoning"), node(g, "diagnosis"))).toBe(false);
    }
  });

  it("builds the same graph from an older backend that sends no effective diagnosis", () => {
    expect(source.diagnosis).toBeNull();
    expect(node(graph, "diagnosis").lines).toContain("rules only - no LLM involved");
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
