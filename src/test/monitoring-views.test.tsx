import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import type { ComponentType, ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi, type Mock } from "vitest";
import {
  getIncidentFn,
  getIncidentMetricsFn,
  getInfrastructureFn,
  getResourceMetricsFn,
  getStatusFn,
  listIncidentEventsFn,
  listIncidentsFn,
} from "@/lib/incidentgpt/incidents.functions";
import detailJson from "@/lib/incidentgpt/fixtures/incident-detail.json";
import aiDetailJson from "@/lib/incidentgpt/fixtures/incident-detail-ai.json";
import fallbackDetailJson from "@/lib/incidentgpt/fixtures/incident-detail-fallback.json";
import eventsJson from "@/lib/incidentgpt/fixtures/incident-events.json";
import metricsMemoryJson from "@/lib/incidentgpt/fixtures/incident-metrics-memory.json";
import infrastructureJson from "@/lib/incidentgpt/fixtures/infrastructure.json";
import listJson from "@/lib/incidentgpt/fixtures/incidents.json";
import metricsJson from "@/lib/incidentgpt/fixtures/metrics-resources.json";
import statusJson from "@/lib/incidentgpt/fixtures/status.json";
import {
  incidentDetailSchema,
  incidentEventListSchema,
  incidentListSchema,
  incidentMetricsSchema,
  infrastructureSchema,
  resourceMetricsSchema,
  serviceStatusSchema,
  type ApiFailureKind,
} from "@/lib/incidentgpt/schemas";

// The pages exactly as Lovable built them, wired to the real hooks and mapper, fed the
// REAL recorded backend responses. Only two framework seams are replaced: the router
// (so a page can render on its own) and the server-function transport (so no Supabase
// session or network is needed). Everything between -- useViewData, source.ts, the
// mapper, the view gate, the components -- is the real code.
// recharts' ResponsiveContainer needs ResizeObserver, which jsdom does not have.
globalThis.ResizeObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
};

const route = vi.hoisted(() => ({ params: {} as Record<string, string> }));

vi.mock("@tanstack/react-router", () => ({
  createFileRoute: () => (options: unknown) => ({ options, useParams: () => route.params }),
  Link: ({
    children,
    to,
    params,
    className,
  }: {
    children?: ReactNode;
    to: string;
    params?: Record<string, string>;
    className?: string;
  }) => (
    <a href={to.replace("$id", params?.id ?? "")} className={className}>
      {children}
    </a>
  ),
}));
vi.mock("@tanstack/react-start", () => ({ useServerFn: <T,>(fn: T) => fn }));
vi.mock("@/lib/incidentgpt/incidents.functions", () => ({
  getStatusFn: vi.fn(),
  listIncidentsFn: vi.fn(),
  getIncidentFn: vi.fn(),
  getIncidentMetricsFn: vi.fn(),
  listIncidentEventsFn: vi.fn(),
  getInfrastructureFn: vi.fn(),
  getResourceMetricsFn: vi.fn(),
}));

const list = incidentListSchema.parse(listJson);
const detail = incidentDetailSchema.parse(detailJson);
const events = incidentEventListSchema.parse(eventsJson);
const incidentMetrics = incidentMetricsSchema.parse(metricsMemoryJson);
const status = serviceStatusSchema.parse(statusJson);
const infrastructure = infrastructureSchema.parse(infrastructureJson);
const metrics = resourceMetricsSchema.parse(metricsJson);
const INCIDENT_ID = detail.summary.incident_id;

const mocks = {
  status: getStatusFn as unknown as Mock,
  list: listIncidentsFn as unknown as Mock,
  incident: getIncidentFn as unknown as Mock,
  incidentMetrics: getIncidentMetricsFn as unknown as Mock,
  events: listIncidentEventsFn as unknown as Mock,
  infrastructure: getInfrastructureFn as unknown as Mock,
  metrics: getResourceMetricsFn as unknown as Mock,
};
const callsToBackend = () =>
  Object.values(mocks).reduce((total, mock) => total + mock.mock.calls.length, 0);

const ok = (data: unknown) => ({ ok: true, fetchedAt: "2026-10-15T20:00:00.000Z", data });
const fail = (kind: ApiFailureKind, message: string) => ({ ok: false, error: { kind, message } });

function backendUp() {
  mocks.status.mockResolvedValue(ok(status));
  mocks.list.mockResolvedValue(ok(list));
  mocks.incident.mockResolvedValue(ok(detail));
  mocks.incidentMetrics.mockResolvedValue(ok(incidentMetrics));
  mocks.events.mockResolvedValue(ok(events));
  mocks.infrastructure.mockResolvedValue(ok(infrastructure));
  mocks.metrics.mockResolvedValue(ok(metrics));
}

async function page(modulePath: string): Promise<ComponentType> {
  const module = (await import(/* @vite-ignore */ modulePath)) as {
    Route: { options: { component: ComponentType } };
  };
  return module.Route.options.component;
}
const PAGES = {
  incidents: () => page("@/routes/_authenticated/incidents.index"),
  incident: () => page("@/routes/_authenticated/incidents.$id"),
  dashboard: () => page("@/routes/_authenticated/dashboard"),
  infrastructure: () => page("@/routes/_authenticated/infrastructure"),
};

async function show(which: keyof typeof PAGES) {
  const Page = await PAGES[which]();
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <Page />
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  Object.values(mocks).forEach((mock) => mock.mockReset());
  window.history.replaceState({}, "", "/");
  sessionStorage.clear();
  route.params = {};
});
afterEach(() => cleanup());

describe("the incident list, with real backend data", () => {
  beforeEach(backendUp);

  it("lists the incidents the backend returned, by their real fields", async () => {
    const { container } = await show("incidents");
    await screen.findByText(/live · updated/i);
    expect(screen.getAllByRole("link").length).toBe(list.items.length);
    expect(screen.getAllByText("Latency degradation — checkout").length).toBeGreaterThan(0);
    expect(screen.getAllByText("Memory exhaustion — payment").length).toBeGreaterThan(0);
    expect(container.textContent).toContain(list.items[0]!.incident_id);
    for (const stage of new Set(list.items.map((i) => i.pipeline_stage))) {
      expect(screen.getAllByText(stage).length).toBeGreaterThan(0);
    }
  });

  it("links each incident to its own investigation page", async () => {
    await show("incidents");
    await screen.findByText(/live · updated/i);
    const hrefs = screen.getAllByRole("link").map((a) => a.getAttribute("href"));
    expect(hrefs).toEqual(list.items.map((i) => `/incidents/${i.incident_id}`));
  });

  it("keeps active and past apart, and never shows a past incident as resolved", async () => {
    const { container } = await show("incidents");
    await screen.findByText(/live · updated/i);
    const active = list.items.filter((i) => i.state === "active").length;
    const past = list.items.filter((i) => i.state === "past").length;
    expect(screen.getAllByText("Active")).toHaveLength(active);
    expect(screen.getAllByText(/^Past/)).toHaveLength(past);
    expect(screen.getByRole("button", { name: `active (${active})` })).toBeTruthy();
    expect(screen.getByRole("button", { name: `past (${past})` })).toBeTruthy();
    for (const badge of screen.getAllByText(/^Past/)) {
      expect(badge.className).not.toMatch(/success/); // never styled as "good"
    }
    expect(container.textContent).not.toMatch(/resolved|mitigated/i);
  });

  it("shows no severity: the backend has none, so there is no column and no filter for it", async () => {
    await show("incidents");
    await screen.findByText(/live · updated/i);
    expect(screen.queryByText("Sev")).toBeNull();
    expect(screen.queryByRole("button", { name: /^sev[1-4]$/i })).toBeNull();
  });

  it("says an incident abstained instead of naming a cause, and shows the score as a score", async () => {
    await show("incidents");
    await screen.findByText(/live · updated/i);
    expect(screen.getAllByText(/No diagnosis \(abstained\)/).length).toBe(
      list.items.filter((i) => i.abstained).length,
    );
    expect(screen.getAllByText(/^score 0\.\d\d$/).length).toBeGreaterThan(0);
    expect(screen.queryByText(/%/)).toBeNull(); // not a probability
  });

  describe("when the AI makes the diagnosis", () => {
    const rows = () => {
      const [first, second] = list.items;
      return {
        ...list,
        items: [
          {
            ...first!,
            top_category: "cpu_throttling", // the rules' own conclusion: not the diagnosis
            abstained: false,
            diagnosis_state: "diagnosed" as const,
            diagnosis_category: "memory_exhaustion",
            diagnosis_source: "ai" as const,
            diagnosis_label: "AI diagnosis",
          },
          {
            ...second!,
            top_category: "memory_exhaustion",
            abstained: false,
            diagnosis_state: "abstained" as const,
            diagnosis_category: null,
            diagnosis_source: "ai" as const,
            diagnosis_label: "AI abstained",
          },
        ],
      };
    };
    const cells = (container: HTMLElement) =>
      [...container.querySelectorAll<HTMLElement>("[data-diagnosis]")].map((c) => c.textContent);

    it("list pill uses diagnosis_category", async () => {
      mocks.list.mockResolvedValue(ok(rows()));
      const { container } = await show("incidents");
      await screen.findByText(/live · updated/i);
      const [diagnosed, abstained] = cells(container);
      expect(diagnosed).toContain("Memory exhaustion");
      expect(diagnosed).toContain("AI diagnosis");
      expect(diagnosed).not.toMatch(/cpu throttling/i);
      // An AI abstention shows as one, not as the cause the rules ranked.
      expect(abstained).toContain("AI abstained");
      expect(abstained).not.toMatch(/memory exhaustion/i);
      expect(abstained).not.toContain("No diagnosis (abstained)");
    });

    it("shows no rules score beside a diagnosis the AI made", async () => {
      mocks.list.mockResolvedValue(ok(rows()));
      const { container } = await show("incidents");
      await screen.findByText(/live · updated/i);
      for (const cell of cells(container)) expect(cell).not.toMatch(/score \d/);
    });

    it("names the source on the dashboard's recent incidents too", async () => {
      mocks.list.mockResolvedValue(ok(rows()));
      const { container } = await show("dashboard");
      await screen.findByText(/live · updated/i);
      expect(container.textContent).toContain("cause:Memory exhaustion");
      expect(container.textContent).toContain("cause:AI abstained");
    });
  });

  it("filters by state", async () => {
    await show("incidents");
    await screen.findByText(/live · updated/i);
    fireEvent.click(screen.getByRole("button", { name: /^active \(/ }));
    expect(screen.getAllByRole("link")).toHaveLength(
      list.items.filter((i) => i.state === "active").length,
    );
  });

  it("is labelled live, never demo", async () => {
    await show("incidents");
    await screen.findByText(/live · updated/i);
    expect(screen.queryByText(/demo data/i)).toBeNull();
  });
});

describe("one incident, with real backend data", () => {
  beforeEach(() => {
    backendUp();
    route.params = { id: INCIDENT_ID };
  });

  it("shows the backend's own account of what happened", async () => {
    await show("incident");
    expect(await screen.findByText(detail.narrative.headline)).toBeTruthy();
    expect(screen.getByText(detail.narrative.verdict.summary)).toBeTruthy();
    for (const finding of detail.narrative.findings) {
      expect(screen.getByText(finding)).toBeTruthy();
    }
    expect(
      screen.getByText(/rules-based diagnosis — the live pipeline does not use an llm/i),
    ).toBeTruthy();
    expect(mocks.incident).toHaveBeenCalledWith({ data: { incidentId: INCIDENT_ID } });
    expect(mocks.events).toHaveBeenCalledWith({ data: { incidentId: INCIDENT_ID, after: 0 } });
  });

  it("shows it as past and aged out, with the honest reason, and not as resolved", async () => {
    const { container } = await show("incident");
    await screen.findByText(detail.narrative.headline);
    expect(screen.getByText("Past · aged out")).toBeTruthy();
    expect(screen.getByText(/nothing in the pipeline verified that it was fixed/i)).toBeTruthy();
    expect(container.textContent).not.toMatch(/resolved|mitigated/i);
    expect(screen.getByText("Memory exhaustion — payment")).toBeTruthy();
  });

  it("shows the pipeline as far as it got, without claiming it is still running", async () => {
    await show("incident");
    await screen.findByText(detail.narrative.headline);
    expect(screen.getAllByText("Awaiting approval").length).toBeGreaterThan(0);
    expect(screen.getAllByText("reached").length).toBe(5);
    expect(screen.queryByText("running")).toBeNull();
  });

  it("ranks the real hypotheses and their scores, and says a score is not a probability", async () => {
    await show("incident");
    await screen.findByText(detail.narrative.headline);
    expect(screen.getAllByText("Memory exhaustion").length).toBeGreaterThan(0);
    expect(
      screen.getByText(detail.correlation!.hypotheses[0]!.hypothesis_score.toFixed(2)),
    ).toBeTruthy();
    expect(screen.getByText(/not a calibrated probability/i)).toBeTruthy();
    expect(
      screen.getByText(new RegExp(`at least ${detail.correlation!.abstain_threshold}`)),
    ).toBeTruthy();
  });

  it("shows the scope the backend resolved, the real timeline and the frozen snapshot", async () => {
    const { container } = await show("incident");
    await screen.findByText(detail.narrative.headline);
    expect(container.textContent).toContain(detail.scope!.pod!);
    expect(container.textContent).toContain(detail.scope!.node!);
    expect(screen.getByText("Incident detected")).toBeTruthy();
    expect(screen.getByText("OOMKilled · namespace demo")).toBeTruthy();
    expect(container.textContent).toContain(detail.snapshot!.evidence_snapshot_id);
    expect(container.textContent).toContain(detail.snapshot!.snapshot_hash!);
  });

  it("marks what the backend still does not provide as unavailable, and shows no invented data", async () => {
    // The metrics and the dependency graph are served now (see below); remediation proposals are not.
    await show("incident");
    await screen.findByText(detail.narrative.headline);
    expect(screen.getByText(/Remediation proposals/).parentElement?.textContent).toMatch(
      /unavailable/,
    );
    expect(screen.getByText(/No AI explanation supplied by the backend/)).toBeTruthy();
    expect(screen.getByText("n/a")).toBeTruthy(); // severity
  });

  it("opens on the investigation graph: every pipeline stage, each with this incident's own state", async () => {
    await show("incident");
    await screen.findByText(detail.narrative.headline);
    const region = screen.getByRole("region", { name: "Investigation pipeline graph" });
    const nodes = Array.from(region.querySelectorAll<HTMLElement>("[data-node]"));
    expect(nodes).toHaveLength(18);
    const at = (id: string) => region.querySelector<HTMLElement>(`[data-node="${id}"]`)!;

    // The front of the pipeline is real: this incident's pod, node, counts and ranked hypotheses.
    expect(within(at("incident_scope")).getByText(`pod ${detail.scope!.pod}`)).toBeTruthy();
    expect(within(at("incident_scope")).getByText(`node ${detail.scope!.node}`)).toBeTruthy();
    expect(within(at("traces")).getByText("40 traces sampled")).toBeTruthy();
    expect(within(at("hypotheses")).getByText("Memory exhaustion 0.69")).toBeTruthy();
    expect(within(at("diagnosis")).getByText("score 0.6941")).toBeTruthy();
    expect(within(at("diagnosis")).getByText("rules only - no LLM involved")).toBeTruthy();
    for (const id of ["alert_trigger", "incident_scope", "metrics", "correlation", "diagnosis"]) {
      expect(at(id).dataset.status, id).toBe("complete");
    }

    // ...and the part this backend does not report says so, rather than looking pending.
    for (const id of [
      "rag",
      "llm_reasoning",
      "remediation_plan",
      "policy_check",
      "approval",
      "execute",
      "verify",
    ]) {
      expect(at(id).dataset.status, id).toBe("unavailable");
    }
    expect(within(at("approval")).getByText("not reported by this backend")).toBeTruthy();
    expect(within(at("llm_reasoning")).getByText(/no confidence computed/)).toBeTruthy();

    // One stage is marked as where the incident got to.
    expect(region.querySelectorAll('[aria-current="step"]')).toHaveLength(1);
    expect(at("diagnosis").getAttribute("aria-current")).toBe("step");
  });

  it("zooms the graph in and out without losing any stage", async () => {
    await show("incident");
    await screen.findByText(detail.narrative.headline);
    const region = screen.getByRole("region", { name: "Investigation pipeline graph" });
    const zoomed = () => region.querySelector("[data-zoom]")!.getAttribute("data-zoom");
    expect(zoomed()).toBe("1");
    expect(screen.getByText("100%")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Zoom out" }));
    fireEvent.click(screen.getByRole("button", { name: "Zoom out" }));
    expect(zoomed()).toBe("0.5");
    expect(screen.getByText("50%")).toBeTruthy();
    // 50% is no longer the floor: fitting all 18 stages on a laptop screen needs about 27-30%.
    expect(screen.getByRole("button", { name: "Zoom out" }).hasAttribute("disabled")).toBe(false);
    fireEvent.click(screen.getByRole("button", { name: "Zoom out" }));
    fireEvent.click(screen.getByRole("button", { name: "Zoom out" }));
    expect(zoomed()).toBe("0.2");
    expect(screen.getByRole("button", { name: "Zoom out" }).hasAttribute("disabled")).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: "Zoom in" }));
    expect(zoomed()).toBe("0.3");
    expect(region.querySelectorAll("[data-node]")).toHaveLength(18);
  });

  it("animates a wire only where evidence flowed, and draws every connection", async () => {
    await show("incident");
    await screen.findByText(detail.narrative.headline);
    const region = screen.getByRole("region", { name: "Investigation pipeline graph" });
    expect(region.querySelectorAll("svg path")).toHaveLength(22);
    // Alert -> scope, scope -> 5 sources, 5 sources -> context, context -> correlation -> hypotheses.
    expect(region.querySelectorAll("svg path[data-live]")).toHaveLength(13);
  });

  it("keeps remediation disabled: there is nothing to approve or reject", async () => {
    await show("incident");
    await screen.findByText(detail.narrative.headline);
    expect(screen.queryByRole("button", { name: /approve|reject|execute/i })).toBeNull();
  });

  describe("when the backend reports what it planned and recorded", () => {
    // A freshly diagnosed incident nobody has acted on, exactly as the backend console reports it.
    const reported = {
      ...detail,
      remediation: {
        plan: { status: "complete", lines: ["restart_pod -> payment", "risk LOW"] },
        policy: { status: "complete", lines: ["allowed - awaiting human approval", "risk LOW"] },
        approval: { status: "pending", lines: ["awaiting a human decision"] },
        execution: { status: "pending", lines: ["nothing approved yet"] },
        verification: { status: "pending", lines: ["nothing executed yet"] },
      },
    };
    beforeEach(() => {
      mocks.incident.mockResolvedValue(ok(reported));
    });

    it("lights the remediation stages in the graph, and leaves the unacted ones pending", async () => {
      await show("incident");
      await screen.findByText(detail.narrative.headline);
      const region = screen.getByRole("region", { name: "Investigation pipeline graph" });
      const at = (id: string) => region.querySelector<HTMLElement>(`[data-node="${id}"]`)!;
      expect(at("remediation_plan").dataset.status).toBe("complete");
      expect(within(at("remediation_plan")).getByText("restart_pod -> payment")).toBeTruthy();
      expect(at("policy_check").dataset.status).toBe("complete");
      for (const id of ["approval", "execute", "verify"]) {
        expect(at(id).dataset.status, id).toBe("pending");
      }
      // Retrieval and the LLM are still not wired in, and say so.
      expect(at("rag").dataset.status).toBe("unavailable");
      expect(at("llm_reasoning").dataset.status).toBe("unavailable");
      // The incident got as far as the policy check, and no further.
      expect(at("policy_check").getAttribute("aria-current")).toBe("step");
      expect(region.querySelectorAll('[aria-current="step"]')).toHaveLength(1);
      // Two more wires carry evidence: diagnosis -> plan -> policy check.
      expect(region.querySelectorAll("svg path[data-live]")).toHaveLength(15);
    });

    it("lists the same stages in the Remediation panel, read-only", async () => {
      await show("incident");
      await screen.findByText(detail.narrative.headline);
      const rows = Array.from(document.querySelectorAll<HTMLElement>("[data-remediation-stage]"));
      expect(rows.map((row) => [row.dataset.remediationStage, row.dataset.status])).toEqual([
        ["Plan", "complete"],
        ["Policy check", "complete"],
        ["Human approval", "pending"],
        ["Execution", "pending"],
        ["Verification", "pending"],
      ]);
      expect(within(rows[2]!).getByText("awaiting a human decision")).toBeTruthy();
      expect(screen.getByText(/Nothing here can approve or run anything/)).toBeTruthy();
      expect(screen.queryByRole("button", { name: /approve|reject|execute/i })).toBeNull();
    });

    it("shows a rejection and a failed execution as what they are", async () => {
      mocks.incident.mockResolvedValue(
        ok({
          ...reported,
          remediation: {
            ...reported.remediation,
            approval: { status: "complete", lines: ["approved by operator"] },
            execution: { status: "failed", lines: ["forbidden: pods/delete"] },
          },
        }),
      );
      await show("incident");
      await screen.findByText(detail.narrative.headline);
      const region = screen.getByRole("region", { name: "Investigation pipeline graph" });
      const execute = region.querySelector<HTMLElement>('[data-node="execute"]')!;
      expect(execute.dataset.status).toBe("failed");
      expect(within(execute).getByText("forbidden: pods/delete")).toBeTruthy();
      expect(execute.getAttribute("aria-current")).toBe("step");
    });
  });

  describe("when an LLM was run beside the pipeline (shadow)", () => {
    const run = {
      mode: "shadow",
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
    const withRun = (change: Record<string, unknown> = {}) =>
      mocks.incident.mockResolvedValue(ok({ ...detail, shadow: { ...run, ...change } }));
    const region = () => screen.getByRole("region", { name: "Investigation pipeline graph" });
    const at = (id: string) => region().querySelector<HTMLElement>(`[data-node="${id}"]`)!;

    it("lights retrieval and the LLM in the graph, dashed and labelled shadow", async () => {
      withRun();
      await show("incident");
      await screen.findByText(detail.narrative.headline);
      for (const id of ["rag", "llm_reasoning"]) {
        expect(at(id).dataset.status, id).toBe("complete");
        expect(at(id).dataset.shadow, id).toBe("true");
        expect(at(id).className, id).toContain("border-dashed");
        expect(within(at(id)).getByText("shadow - not the diagnosis")).toBeTruthy();
      }
      expect(within(at("rag")).getByText("2 runbook chunks")).toBeTruthy();
      expect(
        within(at("llm_reasoning")).getByText("selected Memory exhaustion (0.85)"),
      ).toBeTruthy();
      // The diagnosis is still the rules'.
      expect(within(at("diagnosis")).getByText("rules only - no LLM involved")).toBeTruthy();
      expect(at("diagnosis").dataset.shadow).toBeUndefined();
      expect(at("diagnosis").getAttribute("aria-current")).toBe("step");
      expect(screen.getByText(/Dashed cards are shadow/)).toBeTruthy();
    });

    it("animates the wires inside the shadow branch but never the one into the diagnosis", async () => {
      withRun();
      await show("incident");
      await screen.findByText(detail.narrative.headline);
      // The 13 of the rules' path, plus hypotheses -> retrieval, hypotheses -> LLM, retrieval -> LLM.
      expect(region().querySelectorAll("svg path[data-live]")).toHaveLength(16);
      expect(region().querySelectorAll("svg path")).toHaveLength(22);
    });

    it("shows what the LLM said next to what the rules concluded, as shadow", async () => {
      withRun();
      await show("incident");
      await screen.findByText(detail.narrative.headline);
      const panel = document.querySelector<HTMLElement>("[data-shadow-reasoning]")!;
      expect(panel).toBeTruthy();
      expect(within(panel).getByText("shadow")).toBeTruthy();
      expect(
        within(panel).getByText(/This is not the diagnosis, and nothing acted on it/),
      ).toBeTruthy();
      expect(within(panel).getByText("Rules (the diagnosis)")).toBeTruthy();
      expect(within(panel).getByText("Memory exhaustion (confidence 0.85)")).toBeTruthy();
      expect(within(panel).getByText("The LLM and the rules named the same cause.")).toBeTruthy();
      expect(within(panel).getByText("Repeated OOM kills on the payment container.")).toBeTruthy();
      expect(within(panel).getByText("k8s_resource_event:2508")).toBeTruthy();
      expect(
        within(panel).getByText("Every id it cited exists in this incident's evidence."),
      ).toBeTruthy();
      expect(panel.textContent).toContain("ollama:qwen2.5:7b-instruct");
      expect(panel.textContent).toContain("2 runbook chunks (knowledge 1.0)");
      // It is not an "AI explanation supplied by the backend": that message is replaced, not echoed.
      expect(screen.queryByText(/No AI explanation supplied by the backend/)).toBeNull();
    });

    it("says when the LLM disagreed with the rules, and when its citations were not real", async () => {
      withRun({
        selected_hypothesis: "cpu_throttling",
        grounded: false,
        grounding_problems: [
          "cited evidence reference ids that do not exist: k8s_resource_event:999",
        ],
      });
      await show("incident");
      await screen.findByText(detail.narrative.headline);
      const panel = document.querySelector<HTMLElement>("[data-shadow-reasoning]")!;
      expect(
        within(panel).getByText("The LLM named a different cause from the rules."),
      ).toBeTruthy();
      expect(panel.textContent).toMatch(
        /Not grounded: cited evidence reference ids that do not exist/,
      );
      expect(within(at("llm_reasoning")).getByText("grounding check failed")).toBeTruthy();
    });

    it("shows an abstaining LLM as abstained, with no comparison", async () => {
      withRun({ decision: "abstain", selected_hypothesis: null, reasoning_confidence: 0 });
      await show("incident");
      await screen.findByText(detail.narrative.headline);
      const panel = document.querySelector<HTMLElement>("[data-shadow-reasoning]")!;
      expect(within(panel).getByText("Abstained")).toBeTruthy();
      expect(within(panel).getByText("No comparison: one side named no cause.")).toBeTruthy();
      expect(at("llm_reasoning").dataset.status).toBe("abstained");
    });

    it("renders text a model wrote as text, never as markup", async () => {
      withRun({ rationale: '<img src="x" onerror="alert(1)"> <b>trust me</b>' });
      await show("incident");
      await screen.findByText(detail.narrative.headline);
      const panel = document.querySelector<HTMLElement>("[data-shadow-reasoning]")!;
      expect(panel.querySelector("img")).toBeNull();
      expect(panel.querySelector("b")).toBeNull();
      expect(panel.textContent).toContain('<img src="x" onerror="alert(1)"> <b>trust me</b>');
    });

    it("keeps remediation read-only", async () => {
      withRun();
      await show("incident");
      await screen.findByText(detail.narrative.headline);
      expect(screen.queryByRole("button", { name: /approve|reject|execute/i })).toBeNull();
    });
  });

  describe("when the AI makes the diagnosis (ADR-010)", () => {
    const aiDetail = incidentDetailSchema.parse(aiDetailJson);
    const fallbackDetail = incidentDetailSchema.parse(fallbackDetailJson);
    const MODEL = "lovable-gateway:google/gemini-3.8-flash";
    const region = () => screen.getByRole("region", { name: "Investigation pipeline graph" });
    const at = (id: string) => region().querySelector<HTMLElement>(`[data-node="${id}"]`)!;
    const label = () => document.querySelector<HTMLElement>("[data-diagnosis-label]");
    const seenBefore = () => document.querySelector<HTMLElement>("[data-seen-before]");
    const abstained = () => ({
      ...aiDetail,
      summary: {
        ...aiDetail.summary,
        diagnosis_state: "abstained" as const,
        diagnosis_category: null,
        diagnosis_label: "AI abstained",
      },
      effective_diagnosis: {
        ...aiDetail.effective_diagnosis!,
        state: "abstained" as const,
        category: null,
        label: "AI abstained",
      },
    });

    it("labels the diagnosis as the AI's, names the model and draws the LLM into it", async () => {
      mocks.incident.mockResolvedValue(ok(aiDetail));
      await show("incident");
      await screen.findByText(aiDetail.narrative.headline);
      expect(label()!.textContent).toBe("AI diagnosis");
      expect(within(at("diagnosis")).getByText(`AI diagnosis - ${MODEL}`)).toBeTruthy();
      expect(within(at("diagnosis")).getByText("confidence 0.85")).toBeTruthy();
      for (const id of ["rag", "llm_reasoning"]) {
        expect(at(id).dataset.shadow, id).toBeUndefined();
        expect(within(at(id)).getByText("feeds the diagnosis")).toBeTruthy();
      }
      // Nothing on the page still says the live pipeline is rules only, or that dashed cards are shadow.
      expect(screen.queryByText(/does not use an llm/i)).toBeNull();
      expect(screen.queryByText(/Dashed cards are shadow/)).toBeNull();
      expect(
        screen.getByText(/Diagnosed by the AI \(lovable-gateway:google\/gemini-3\.8-flash\)/),
      ).toBeTruthy();
    });

    it("offers Approve and Reject as links into the console for an incident awaiting a decision", async () => {
      mocks.incident.mockResolvedValue(ok(aiDetail));
      await show("incident");
      await screen.findByText(aiDetail.narrative.headline);
      const href = `http://localhost:8000/ui/incidents/${aiDetail.summary.incident_id}/workspace`;
      expect(screen.getByRole("link", { name: /^Approve in console/ }).getAttribute("href")).toBe(
        href,
      );
      expect(screen.getByRole("link", { name: /^Reject in console/ }).getAttribute("href")).toBe(
        href,
      );
      // They are links: nothing on the page is a button that approves, rejects or runs anything.
      expect(screen.queryByRole("button", { name: /approve|reject|execute/i })).toBeNull();
    });

    it("shows no console links when the backend reported no remediation stages", async () => {
      await show("incident");
      await screen.findByText(detail.narrative.headline);
      expect(screen.queryByRole("link", { name: /in console/ })).toBeNull();
    });

    it("shows the AI's own rationale as the explanation, with its source, and as text only", async () => {
      mocks.incident.mockResolvedValue(
        ok({
          ...aiDetail,
          effective_diagnosis: {
            ...aiDetail.effective_diagnosis!,
            explanation: '<img src="x" onerror="alert(1)"> <b>trust me</b>',
          },
        }),
      );
      await show("incident");
      await screen.findByText(aiDetail.narrative.headline);
      const panel = document.querySelector<HTMLElement>("[data-ai-diagnosis]")!;
      expect(panel.textContent).toContain('<img src="x" onerror="alert(1)"> <b>trust me</b>');
      expect(panel.querySelector("img")).toBeNull();
      expect(panel.querySelector("b")).toBeNull();
      expect(panel.textContent).toContain(MODEL);
      expect(panel.textContent).toContain("confidence 0.85");
    });

    it("shows a rules fallback as the rules', with the label saying why", async () => {
      mocks.incident.mockResolvedValue(ok(fallbackDetail));
      await show("incident");
      await screen.findByText(fallbackDetail.narrative.headline);
      expect(label()!.textContent).toBe("rules (AI unavailable)");
      expect(within(at("diagnosis")).getByText("rules (AI unavailable)")).toBeTruthy();
      expect(screen.getByText(/The rules' conclusion stands.*did not answer in time/)).toBeTruthy();
      // The AI's run is still shown, as shadow: it did not make this diagnosis.
      expect(at("llm_reasoning").dataset.shadow).toBe("true");
      expect(document.querySelector("[data-ai-diagnosis]")).toBeNull();
    });

    it("shows AI abstained as abstained and not as the rules category", async () => {
      mocks.incident.mockResolvedValue(ok(abstained()));
      await show("incident");
      await screen.findByText(aiDetail.narrative.headline);
      expect(label()!.textContent).toBe("AI abstained");
      expect(at("diagnosis").dataset.status).toBe("abstained");
      expect(within(at("diagnosis")).queryByText(/memory exhaustion/i)).toBeNull();
      expect(screen.getByText(/The AI abstained: it named no cause/)).toBeTruthy();
    });

    it("seen before panel text with history", async () => {
      mocks.incident.mockResolvedValue(ok(aiDetail));
      await show("incident");
      await screen.findByText(aiDetail.narrative.headline);
      const panel = seenBefore()!;
      expect(within(panel).getByText("Seen before")).toBeTruthy();
      expect(
        within(panel).getByText("7 times - last fix restart_pod - worked 7 of 7 - about 3 min"),
      ).toBeTruthy();
      expect(panel.querySelectorAll("li")).toHaveLength(3);
      expect(panel.textContent).toContain("2026-10-26 18:02 UTC · verified · restart_pod");
      // A record of what happened, not a claim that this incident is the same.
      expect(panel.textContent).toMatch(/not proof that this incident is the same/);
    });

    it("seen before panel says none without history", async () => {
      mocks.incident.mockResolvedValue(ok(fallbackDetail));
      await show("incident");
      await screen.findByText(fallbackDetail.narrative.headline);
      expect(within(seenBefore()!).getByText("No similar past incident")).toBeTruthy();
    });

    it("says the past could not be read, rather than that there was none", async () => {
      mocks.incident.mockResolvedValue(
        ok({
          ...fallbackDetail,
          seen_before: { ...fallbackDetail.seen_before!, unavailable: "OperationalError" },
        }),
      );
      await show("incident");
      await screen.findByText(fallbackDetail.narrative.headline);
      expect(
        within(seenBefore()!).getByText("Past incidents could not be read (OperationalError)"),
      ).toBeTruthy();
      expect(screen.queryByText("No similar past incident")).toBeNull();
    });

    it("shows no seen-before panel and no diagnosis label for a backend that predates both", async () => {
      await show("incident");
      await screen.findByText(detail.narrative.headline);
      expect(seenBefore()).toBeNull();
      expect(label()).toBeNull();
      expect(
        screen.getByText(/rules-based diagnosis — the live pipeline does not use an llm/i),
      ).toBeTruthy();
    });
  });

  describe("the incident's own metrics and its dependency topology", () => {
    const metricsPanel = () => document.querySelector<HTMLElement>("[data-incident-metrics]");
    const topologyPanel = () => document.querySelector<HTMLElement>("[data-incident-topology]");
    const open = async () => {
      await show("incident");
      await screen.findByText(detail.narrative.headline);
    };

    it("draws the incident's own series, one chart each, from Prometheus, and says nothing is estimated", async () => {
      await open();
      await waitFor(() => expect(metricsPanel()).toBeTruthy());
      const panel = metricsPanel()!;
      expect(panel.querySelectorAll("[data-metric-chart]")).toHaveLength(5);
      for (const series of incidentMetrics.series) {
        expect(panel.textContent, series.name).toContain(series.label);
      }
      expect(panel.textContent).toMatch(/Read from Prometheus/);
      expect(panel.textContent).toMatch(/nothing is estimated/i);
      expect(panel.textContent).not.toMatch(/Not available/);
      expect(mocks.incidentMetrics).toHaveBeenCalledWith({ data: { incidentId: INCIDENT_ID } });
    });

    it("says which series Prometheus could not give, and keeps the ones it did", async () => {
      mocks.incidentMetrics.mockResolvedValue(
        ok({
          ...incidentMetrics,
          series: incidentMetrics.series.slice(0, 2),
          unavailable: ["cpu_throttled_pct", "replicas_unavailable", "container_restarts"],
        }),
      );
      await open();
      await waitFor(() => expect(metricsPanel()).toBeTruthy());
      const panel = metricsPanel()!;
      expect(panel.querySelectorAll("[data-metric-chart]")).toHaveLength(2);
      expect(panel.textContent).toMatch(/Not available: .*CPU throttled/);
      expect(panel.textContent).toMatch(/Not available: .*Replicas unavailable/);
      expect(panel.textContent).toMatch(/Not available: .*Container restarts/);
    });

    it("says Prometheus had nothing, rather than drawing an empty chart, when no series could be read", async () => {
      mocks.incidentMetrics.mockResolvedValue(
        ok({
          ...incidentMetrics,
          series: [],
          unavailable: incidentMetrics.series.map((s) => s.name),
        }),
      );
      await open();
      await waitFor(() => expect(metricsPanel()).toBeTruthy());
      expect(metricsPanel()!.querySelectorAll("[data-metric-chart]")).toHaveLength(0);
      expect(metricsPanel()!.textContent).toMatch(/Prometheus had no data for this incident/);
    });

    it("says the metrics could not be loaded when only that call fails, and still shows the incident", async () => {
      mocks.incidentMetrics.mockResolvedValue(fail("upstream", "the backend could not answer"));
      await open();
      expect(metricsPanel()).toBeNull();
      expect(screen.getByText(/Metric time series/).closest("div")?.textContent).toMatch(
        /unavailable.*could not be loaded/s,
      );
      expect(screen.getByText(detail.narrative.headline)).toBeTruthy();
    });

    it("draws the dependency topology from the incident's scope, with each service's health", async () => {
      await open();
      await waitFor(() => expect(topologyPanel()).toBeTruthy());
      const panel = topologyPanel()!;
      const graph = within(panel).getByRole("img", { name: "Service dependency topology" });
      // The incident's service and the one the backend resolved as its upstream, each with its health.
      expect(within(graph).getByText("payment: healthy")).toBeTruthy();
      expect(within(graph).getByText("checkout: healthy")).toBeTruthy();
      expect(panel.textContent).toMatch(/services the backend identified for this incident/);
    });

    it("shows a service the infrastructure view reports as critical as down", async () => {
      mocks.infrastructure.mockResolvedValue(
        ok({
          ...infrastructure,
          topology: {
            ...infrastructure.topology!,
            nodes: infrastructure.topology!.nodes.map((n) =>
              n.id === "workload:payment" ? { ...n, status: "critical" as const } : n,
            ),
          },
        }),
      );
      await open();
      await waitFor(() => expect(topologyPanel()).toBeTruthy());
      expect(within(topologyPanel()!).getByText("payment: down")).toBeTruthy();
    });

    it("still draws the topology, health unknown, when the infrastructure call fails", async () => {
      mocks.infrastructure.mockResolvedValue(fail("upstream", "prometheus is down"));
      await open();
      await waitFor(() => expect(topologyPanel()).toBeTruthy());
      expect(within(topologyPanel()!).getByText("payment: unknown")).toBeTruthy();
      expect(within(topologyPanel()!).getByText("checkout: unknown")).toBeTruthy();
    });

    it("says the dependency graph is unavailable for an incident that has not been scoped", async () => {
      mocks.incident.mockResolvedValue(ok({ ...detail, scope: null }));
      await open();
      expect(topologyPanel()).toBeNull();
      expect(screen.getByText(/The dependency graph/).closest("div")?.textContent).toMatch(
        /unavailable.*not been scoped yet/s,
      );
    });
  });

  it("still shows the incident when only the timeline fails to load", async () => {
    mocks.events.mockResolvedValue(
      fail("upstream", "The IncidentGPT backend returned an error (HTTP 500)"),
    );
    await show("incident");
    expect(await screen.findByText(detail.narrative.headline)).toBeTruthy();
    expect(screen.getByText(/The event timeline/).parentElement?.textContent).toMatch(
      /unavailable/,
    );
  });

  it("says not found for an incident the backend does not have", async () => {
    mocks.incident.mockResolvedValue(fail("not_found", "Not found"));
    await show("incident");
    expect(await screen.findByText("Not found")).toBeTruthy();
    expect(screen.queryByText(detail.narrative.headline)).toBeNull();
  });

  it("does not ask the backend about an id that cannot be an incident (and is not a demo id in live mode)", async () => {
    route.params = { id: "INC-2041" };
    await show("incident");
    expect(await screen.findByText("Not found")).toBeTruthy();
    expect(callsToBackend()).toBe(0);
  });
});

describe("the dashboard, with real backend data", () => {
  beforeEach(backendUp);
  const latestActive = list.items.find((i) => i.state === "active")!;
  const cell = (label: string) => screen.getByText(label).nextElementSibling?.textContent;

  it("reports the backend's own counts, window and database state", async () => {
    await show("dashboard");
    await screen.findByText(/live · updated/i);
    expect(cell("Active incidents")).toBe(String(list.counts.active));
    expect(
      screen.getByText(
        `${list.counts.past} past · active = last ${list.active_window_minutes} min`,
      ),
    ).toBeTruthy();
    expect(screen.getByText("Connected")).toBeTruthy();
    expect(screen.getByText(/db ok/)).toBeTruthy();
  });

  it("takes the system status from the cluster's own node and workload statuses, not from incidents", async () => {
    const { container } = await show("dashboard");
    await screen.findByText(/live · updated/i);
    // Every node and workload the backend read is healthy, so that is what the status says.
    expect(infrastructure.topology!.nodes.every((n) => n.status === "healthy")).toBe(true);
    expect(cell("System")).toBe("Healthy");
    // ...and it says that is all it is: the nodes and workloads, not the incidents.
    expect(screen.getByText("nodes & workloads")).toBeTruthy();
    expect(cell("Active incidents")).toBe(String(list.counts.active));
    expect(container.textContent).not.toMatch(/resolved|mitigated/i);
  });

  it("reports a degraded system when the cluster says a workload is degraded", async () => {
    mocks.infrastructure.mockResolvedValue(
      ok({
        ...infrastructure,
        topology: {
          ...infrastructure.topology!,
          nodes: infrastructure.topology!.nodes.map((n) =>
            n.name === "payment" ? { ...n, status: "degraded" } : n,
          ),
        },
      }),
    );
    await show("dashboard");
    await screen.findByText(/live · updated/i);
    expect(cell("System")).toBe("Degraded");
  });

  it("shows no severity or per-service health: it says they are not provided", async () => {
    await show("dashboard");
    await screen.findByText(/live · updated/i);
    expect(cell("Critical")).toBe("—");
    expect(screen.getByText("severity not provided")).toBeTruthy();
    expect(cell("Services")).toBe("—");
    expect(screen.getAllByText("no telemetry")).toHaveLength(1);
    expect(screen.queryByText("n/a")).toBeNull(); // no per-row severity placeholder noise
  });

  it("counts the cluster as up from the nodes it read, under the name the backend was given", async () => {
    await show("dashboard");
    await screen.findByText(/live · updated/i);
    expect(cell("Clusters up")).toBe("1/1");
  });

  it("lists the most recent real incidents, each linking to its investigation page", async () => {
    await show("dashboard");
    await screen.findByText(/live · updated/i);
    const hrefs = screen.getAllByRole("link").map((a) => a.getAttribute("href"));
    for (const item of list.items.slice(0, 5)) {
      expect(hrefs).toContain(`/incidents/${item.incident_id}`);
    }
    expect(screen.getAllByText("Active").length).toBe(
      list.items.slice(0, 5).filter((i) => i.state === "active").length,
    );
  });

  it("shows the latest active incident's own recorded events as the activity feed", async () => {
    await show("dashboard");
    await screen.findByText(/live · updated/i);
    await screen.findByText("Incident detected");
    expect(mocks.events).toHaveBeenCalledWith({
      data: { incidentId: latestActive.incident_id, after: 0 },
    });
    expect(screen.getByText("OOMKilled · namespace demo")).toBeTruthy();
  });

  it("says activity could not be loaded when only that call fails, and still shows the rest", async () => {
    mocks.events.mockResolvedValue(fail("upstream", "down"));
    await show("dashboard");
    await screen.findByText(/live · updated/i);
    expect(screen.getByText(/Pipeline activity/).parentElement?.textContent).toMatch(/unavailable/);
    expect(cell("Active incidents")).toBe(String(list.counts.active));
  });

  it("asks for no activity when there is no active incident, and says so", async () => {
    mocks.list.mockResolvedValue(
      ok({
        ...list,
        items: list.items.filter((i) => i.state === "past"),
        counts: { active: 0, past: list.counts.past },
      }),
    );
    await show("dashboard");
    await screen.findByText(/live · updated/i);
    expect(screen.getByText("No active incident")).toBeTruthy();
    expect(mocks.events).not.toHaveBeenCalled();
  });

  it("shows the cluster's real CPU, memory and network, read from the two telemetry endpoints", async () => {
    const { container } = await show("dashboard");
    await screen.findByText(/live · updated/i);
    expect(mocks.infrastructure).toHaveBeenCalledTimes(1);
    expect(mocks.metrics).toHaveBeenCalledWith({ data: { minutes: 30 } });
    // CPU and memory are each labelled as the average of the nodes, with the latest real value.
    expect(await screen.findAllByText(/average of nodes/)).toHaveLength(2);
    const mean = (values: Record<string, number>) => {
      const all = Object.values(values);
      return Math.round((all.reduce((a, b) => a + b, 0) / all.length) * 10) / 10;
    };
    const latestCpu = mean(metrics.cpu!.points.at(-1)!.values);
    const latestMemory = mean(metrics.memory!.points.at(-1)!.values);
    expect(screen.getAllByText(`${latestCpu}%`).length).toBeGreaterThan(0);
    expect(screen.getAllByText(`${latestMemory}%`).length).toBeGreaterThan(0);
    expect(screen.getByText("Throughput (MB/s)")).toBeTruthy();
    expect(screen.getByText("Errors (/s)")).toBeTruthy();
    expect(container.textContent).not.toMatch(/kind-demo|38 running/);
    expect(screen.queryByText(/demo data/i)).toBeNull();
  });

  it("shows the cluster's real Kubernetes health counts", async () => {
    await show("dashboard");
    await screen.findByText(/live · updated/i);
    const { pods, nodes, deployments } = infrastructure.kube!;
    expect(screen.getByText(`${pods.running} running`)).toBeTruthy();
    expect(screen.getByText(`${nodes.ready} ready`)).toBeTruthy();
    expect(screen.getByText(`${deployments.available} available`)).toBeTruthy();
    // The backend has no per-service health, so there is no Services row to invent.
    expect(screen.queryByText("Services", { selector: "span" })).toBeNull();
  });

  it("shows the real topology: the nodes and the workloads", async () => {
    await show("dashboard");
    await screen.findByText(/live · updated/i);
    for (const node of infrastructure.topology!.nodes) {
      expect(screen.getAllByText(node.name).length).toBeGreaterThan(0);
    }
  });

  it("marks every telemetry panel unavailable, and the status unknown, when neither call answers", async () => {
    mocks.infrastructure.mockResolvedValue(fail("upstream", "down"));
    mocks.metrics.mockResolvedValue(fail("upstream", "down"));
    const { container } = await show("dashboard");
    await screen.findByText(/live · updated/i);
    for (const what of [
      "CPU utilization",
      "Memory utilization",
      "Network throughput",
      "Kubernetes health",
      "Cluster topology",
    ]) {
      const says = screen
        .getAllByText(what)
        .some((el) => /unavailable/.test(el.parentElement?.textContent ?? ""));
      expect(says, what).toBe(true);
    }
    expect(cell("System")).toBe("Unknown");
    expect(screen.queryByText("nodes & workloads")).toBeNull(); // nothing to base a status on
    expect(cell("Clusters up")).toBe("—");
    // ...and the incidents, which came from a different call, are still there.
    expect(cell("Active incidents")).toBe(String(list.counts.active));
    expect(container.textContent).not.toMatch(/kind-demo|38 running|incidentgpt-worker/);
  });

  it("marks only the parts Prometheus could not give as unavailable", async () => {
    mocks.metrics.mockResolvedValue(
      ok({ ...metrics, cpu: null, network: null, unavailable: ["cpu", "network"] }),
    );
    mocks.infrastructure.mockResolvedValue(
      ok({ ...infrastructure, topology: null, unavailable: ["topology"] }),
    );
    await show("dashboard");
    await screen.findByText(/live · updated/i);
    const unavailable = (what: string) =>
      screen
        .getAllByText(what)
        .some((el) => /unavailable/.test(el.parentElement?.textContent ?? ""));
    expect(unavailable("CPU utilization")).toBe(true);
    expect(unavailable("Network throughput")).toBe(true);
    expect(unavailable("Cluster topology")).toBe(true);
    // What it did read is shown, not blanked out with the rest.
    expect(screen.getAllByText(/average of nodes/)).toHaveLength(1); // memory only
    expect(screen.getByText(`${infrastructure.kube!.pods.running} running`)).toBeTruthy();
    expect(cell("System")).toBe("Unknown"); // no topology, so no status
  });

  it("says every panel is unavailable when Prometheus is down and the backend answers with nothing", async () => {
    mocks.metrics.mockResolvedValue(
      ok({
        ...metrics,
        cpu: null,
        memory: null,
        network: null,
        unavailable: ["cpu", "memory", "network"],
      }),
    );
    mocks.infrastructure.mockResolvedValue(
      ok({
        ...infrastructure,
        cluster_name: null,
        nodes: null,
        kube: null,
        topology: null,
        unavailable: ["nodes", "kube", "topology"],
      }),
    );
    await show("dashboard");
    await screen.findByText(/live · updated/i);
    expect(screen.getAllByText(/could not read this from Prometheus/)).toHaveLength(5);
    expect(cell("System")).toBe("Unknown");
    expect(cell("Clusters up")).toBe("—");
  });

  it("still shows the incident numbers when only the status call fails", async () => {
    mocks.status.mockResolvedValue(fail("upstream", "down"));
    await show("dashboard");
    await screen.findByText(/live · updated/i);
    expect(screen.queryByText(/db ok/)).toBeNull();
    expect(cell("Active incidents")).toBe(String(list.counts.active));
  });
});

describe("the infrastructure page, live", () => {
  beforeEach(backendUp);
  const unavailable = (what: string) =>
    screen.getAllByText(what).some((el) => /unavailable/.test(el.parentElement?.textContent ?? ""));

  it("shows the real nodes, workloads, Kubernetes health, CPU, memory and network, labelled live", async () => {
    const { container } = await show("infrastructure");
    await screen.findByText(/live · updated/i);
    expect(mocks.infrastructure).toHaveBeenCalledTimes(1);
    expect(mocks.metrics).toHaveBeenCalledWith({ data: { minutes: 30 } });
    for (const node of infrastructure.topology!.nodes) {
      expect(screen.getAllByText(node.name).length).toBeGreaterThan(0);
    }
    const { pods, nodes, deployments } = infrastructure.kube!;
    expect(screen.getByText(`${pods.running} running`)).toBeTruthy();
    expect(screen.getByText(`${nodes.ready} ready`)).toBeTruthy();
    expect(screen.getByText(`${deployments.available} available`)).toBeTruthy();
    expect(screen.getAllByText(/average of nodes/)).toHaveLength(2);
    expect(screen.getByText("Throughput (MB/s)")).toBeTruthy();
    expect(screen.queryByText(/demo data/i)).toBeNull();
    expect(container.textContent).not.toMatch(/kind-demo|node-b|38 running/);
  });

  it("says what the topology covers: the workloads of one namespace, and Kubernetes health is cluster-wide", async () => {
    await show("infrastructure");
    await screen.findByText(/live · updated/i);
    expect(screen.getByText(`Topology · workloads in ${infrastructure.namespace}`)).toBeTruthy();
    expect(screen.getByText("Kubernetes health · whole cluster")).toBeTruthy();
  });

  it("shows the status of each node and workload as the backend gave it", async () => {
    await show("infrastructure");
    await screen.findByText(/live · updated/i);
    expect(screen.getAllByText("healthy")).toHaveLength(infrastructure.topology!.nodes.length);
  });

  it("flags a node under pressure, and names it", async () => {
    mocks.infrastructure.mockResolvedValue(
      ok({
        ...infrastructure,
        nodes: infrastructure.nodes!.map((n) =>
          n.name === "incidentgpt-worker" ? { ...n, pressure: ["MemoryPressure"] } : n,
        ),
      }),
    );
    await show("infrastructure");
    await screen.findByText(/live · updated/i);
    expect(screen.getAllByText("pressure: incidentgpt-worker")).toHaveLength(2); // CPU and memory
  });

  it("shows a degraded workload as degraded, not healthy", async () => {
    mocks.infrastructure.mockResolvedValue(
      ok({
        ...infrastructure,
        topology: {
          ...infrastructure.topology!,
          nodes: infrastructure.topology!.nodes.map((n) =>
            n.name === "payment" ? { ...n, status: "degraded" } : n,
          ),
        },
      }),
    );
    await show("infrastructure");
    await screen.findByText(/live · updated/i);
    expect(screen.getAllByText("degraded")).toHaveLength(1);
    expect(screen.getAllByText("healthy")).toHaveLength(infrastructure.topology!.nodes.length - 1);
  });

  it("marks only what Prometheus could not give as unavailable, and keeps the rest", async () => {
    mocks.metrics.mockResolvedValue(ok({ ...metrics, memory: null, unavailable: ["memory"] }));
    await show("infrastructure");
    await screen.findByText(/live · updated/i);
    expect(unavailable("Memory utilization")).toBe(true);
    expect(screen.getAllByText(/average of nodes/)).toHaveLength(1); // CPU only
    expect(screen.getByText(`${infrastructure.kube!.pods.running} running`)).toBeTruthy();
  });

  it("says the backend is connected but read nothing, when every part is null", async () => {
    mocks.metrics.mockResolvedValue(
      ok({
        ...metrics,
        cpu: null,
        memory: null,
        network: null,
        unavailable: ["cpu", "memory", "network"],
      }),
    );
    mocks.infrastructure.mockResolvedValue(
      ok({
        ...infrastructure,
        cluster_name: null,
        nodes: null,
        kube: null,
        topology: null,
        unavailable: ["nodes", "kube", "topology"],
      }),
    );
    const { container } = await show("infrastructure");
    expect(await screen.findByText(/could not read any cluster telemetry/)).toBeTruthy();
    for (const what of [
      "Cluster topology",
      "Kubernetes health",
      "CPU utilization",
      "Memory utilization",
      "Network throughput",
    ]) {
      expect(unavailable(what), what).toBe(true);
    }
    expect(container.textContent).not.toMatch(/kind-demo|node-b|38 running|incidentgpt-worker/);
    expect(screen.queryByText(/demo data/i)).toBeNull();
  });

  it("shows Backend not connected, not an empty page, when neither call can reach the backend", async () => {
    const down = fail("unreachable", "Could not reach the IncidentGPT backend");
    mocks.infrastructure.mockResolvedValue(down);
    mocks.metrics.mockResolvedValue(down);
    const { container } = await show("infrastructure");
    expect(await screen.findByText("Backend not connected")).toBeTruthy();
    expect(container.textContent).not.toMatch(/kind-demo|incidentgpt-worker|INC-20\d\d/);
    expect(screen.queryByText(/^demo data$/i)).toBeNull();
  });

  it("still shows what it has when only one of the two calls fails", async () => {
    mocks.metrics.mockResolvedValue(fail("upstream", "down"));
    await show("infrastructure");
    await screen.findByText(/live · updated/i);
    expect(screen.getByText(`${infrastructure.kube!.pods.running} running`)).toBeTruthy();
    for (const what of ["CPU utilization", "Memory utilization", "Network throughput"]) {
      expect(unavailable(what), what).toBe(true);
    }
  });

  it("offers demo data only on request, and shows it labelled", async () => {
    const down = fail("unreachable", "Could not reach the IncidentGPT backend");
    mocks.infrastructure.mockResolvedValue(down);
    mocks.metrics.mockResolvedValue(down);
    await show("infrastructure");
    const button = await screen.findByRole("button", { name: /preview layout with demo data/i });
    expect(screen.queryByText("kind-demo")).toBeNull();
    fireEvent.click(button);
    expect(await screen.findByText("kind-demo")).toBeTruthy();
    expect(screen.getAllByText(/demo data/i).length).toBeGreaterThan(0);
  });
});

describe("when the live backend cannot be used, the page says so and never shows demo data", () => {
  const DEMO_MARKERS = /INC-20\d\d|payments-api|prod-eu-1|kind-demo/;

  it("not configured: names the settings to fix", async () => {
    mocks.list.mockResolvedValue(fail("not_configured", "The IncidentGPT API is not configured"));
    const { container } = await show("incidents");
    expect(await screen.findByText("Backend not connected")).toBeTruthy();
    expect(container.textContent).toMatch(/INCIDENTGPT_API_URL/);
    expect(container.textContent).not.toMatch(DEMO_MARKERS);
    expect(screen.queryByText(/^demo data$/i)).toBeNull(); // no demo badge
  });

  it("unreachable: says the backend cannot be reached, with the way to start it", async () => {
    mocks.list.mockResolvedValue(fail("unreachable", "Could not reach the IncidentGPT backend"));
    const { container } = await show("incidents");
    expect(await screen.findByText("Backend not connected")).toBeTruthy();
    expect(container.textContent).toMatch(/Could not reach the IncidentGPT backend/);
    expect(container.textContent).toMatch(/host\.sh/);
    expect(container.textContent).not.toMatch(DEMO_MARKERS);
  });

  it("a backend error: says so and that demo data is never substituted", async () => {
    mocks.list.mockResolvedValue(
      fail("upstream", "The IncidentGPT backend returned an error (HTTP 500)"),
    );
    const { container } = await show("incidents");
    expect(await screen.findByText("Couldn't load data")).toBeTruthy();
    expect(container.textContent).toMatch(/HTTP 500/);
    expect(container.textContent).toMatch(/Demo data is never substituted/);
    expect(container.textContent).not.toMatch(DEMO_MARKERS);
    expect(screen.queryByRole("button", { name: /demo data/i })).toBeNull();
  });

  it("a contract mismatch: tells you the two disagree", async () => {
    mocks.list.mockResolvedValue(
      fail(
        "bad_response",
        "The IncidentGPT backend's response did not match the expected contract",
      ),
    );
    const { container } = await show("incidents");
    expect(await screen.findByText("Couldn't load data")).toBeTruthy();
    expect(container.textContent).toMatch(/disagree about the API contract/);
  });

  it("a signed-in account that is not an operator: says so", async () => {
    mocks.list.mockRejectedValue(
      new Error("Forbidden: this account is not an authorized IncidentGPT operator"),
    );
    const { container } = await show("incidents");
    expect(await screen.findByText("Not an authorized operator")).toBeTruthy();
    expect(container.textContent).toMatch(/INCIDENTGPT_OPERATOR_EMAILS/);
    expect(container.textContent).not.toMatch(DEMO_MARKERS);
  });

  it("offers demo data only as an explicit button, and shows it only after that click", async () => {
    mocks.list.mockResolvedValue(fail("unreachable", "Could not reach the IncidentGPT backend"));
    await show("incidents");
    const button = await screen.findByRole("button", { name: /preview layout with demo data/i });
    expect(screen.queryByText(/INC-2041/)).toBeNull();
    fireEvent.click(button);
    expect(await screen.findByText(/INC-2041/)).toBeTruthy();
    expect(screen.getAllByText(/demo data/i).length).toBeGreaterThan(0);
  });
});

describe("explicit fixture mode", () => {
  beforeEach(() => {
    backendUp();
    window.history.replaceState({}, "", "/incidents?fixtures=1");
  });

  it("shows the demo incidents, labelled as demo, and makes no backend request", async () => {
    await show("incidents");
    expect(await screen.findByText(/INC-2041/)).toBeTruthy();
    expect(screen.getAllByText(/demo data/i).length).toBeGreaterThan(0);
    expect(callsToBackend()).toBe(0);
  });

  it("gives its demo incidents the backend's states, not 'resolved'", async () => {
    const { container } = await show("incidents");
    await screen.findByText(/INC-2041/);
    expect(screen.getAllByText("Active").length).toBeGreaterThan(0);
    expect(screen.getAllByText(/^Past/).length).toBeGreaterThan(0);
    expect(container.textContent).not.toMatch(/resolved|mitigated/i);
  });

  it("does not show real incident data in demo mode", async () => {
    const { container } = await show("incidents");
    await screen.findByText(/INC-2041/);
    await waitFor(() => expect(callsToBackend()).toBe(0));
    expect(container.textContent).not.toContain(list.items[0]!.incident_id);
  });

  it("shows the demo incident's graph under the Demo data label, with no backend request", async () => {
    window.history.replaceState({}, "", "/incidents/INC-2041?fixtures=1");
    route.params = { id: "INC-2041" };
    await show("incident");
    const region = await screen.findByRole("region", { name: "Investigation pipeline graph" });
    expect(region.querySelectorAll("[data-node]")).toHaveLength(18);
    expect(within(region).getByText("pod payments-api-7d9c")).toBeTruthy();
    expect(screen.getAllByText(/demo data/i).length).toBeGreaterThan(0);
    expect(callsToBackend()).toBe(0);
  });

  it("shows the demo dashboard: labelled, no backend request, demo telemetry and incidents", async () => {
    window.history.replaceState({}, "", "/dashboard?fixtures=1");
    const { container } = await show("dashboard");
    expect(await screen.findByText("kind-demo")).toBeTruthy();
    expect(screen.getAllByText(/demo data/i).length).toBeGreaterThan(0);
    expect(callsToBackend()).toBe(0);
    expect(screen.getByText("38 running")).toBeTruthy();
    expect(screen.getAllByText(/Memory exhaustion|OOMKilled/).length).toBeGreaterThan(0);
    expect(container.textContent).not.toContain(list.items[0]!.incident_id);
    expect(container.textContent).not.toMatch(/resolved|mitigated/i);
  });

  it("shows the demo infrastructure with demo telemetry, labelled, with no backend request", async () => {
    window.history.replaceState({}, "", "/infrastructure?fixtures=1");
    await show("infrastructure");
    expect(await screen.findByText("kind-demo")).toBeTruthy();
    expect(screen.getAllByText(/demo data/i).length).toBeGreaterThan(0);
    expect(screen.queryByText(/could not read/i)).toBeNull();
    expect(callsToBackend()).toBe(0);
  });
});
