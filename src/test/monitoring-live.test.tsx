import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, render, screen } from "@testing-library/react";
import type { ComponentType, ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createIncidentGptClient } from "@/lib/incidentgpt/client.server";

// Opt-in, read-only: renders Lovable's real pages from the LIVE FastAPI backend and
// compares what is on screen with what the API itself returns (the oracle).
//
//   INCIDENTGPT_LIVE_TEST=1 node --env-file=.env.local node_modules/vitest/vitest.mjs run src/test/monitoring-live.test.tsx
//
// Replaced here: the router and the server-function transport (no Supabase session in a
// test), the latter by the real server-side wrapper over the real backend client, so the
// data is exactly what an operator's request would fetch. It does not exercise sign-in or
// the operator gate (unit-tested separately); it proves the part after them.
const enabled = process.env.INCIDENTGPT_LIVE_TEST === "1";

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
  }: {
    children?: ReactNode;
    to: string;
    params?: Record<string, string>;
  }) => <a href={to.replace("$id", params?.id ?? "")}>{children}</a>,
}));
vi.mock("@tanstack/react-start", () => ({ useServerFn: <T,>(fn: T) => fn }));
vi.mock("@/lib/incidentgpt/incidents.functions", async () => {
  const server = await import("@/lib/incidentgpt/incidents.server");
  const actor = "live-test";
  return {
    getStatusFn: () => server.getStatus(),
    listIncidentsFn: ({ data }: { data: Parameters<typeof server.listIncidents>[0] }) =>
      server.listIncidents(data, actor),
    getIncidentFn: ({ data }: { data: { incidentId: string } }) =>
      server.getIncident(data.incidentId, actor),
    getIncidentMetricsFn: ({ data }: { data: { incidentId: string } }) =>
      server.getIncidentMetrics(data.incidentId, actor),
    listIncidentEventsFn: ({ data }: { data: { incidentId: string; after: number } }) =>
      server.listIncidentEvents(data.incidentId, { after: data.after }, actor),
    getInfrastructureFn: () => server.getInfrastructure(actor),
    getResourceMetricsFn: ({ data }: { data: { minutes: number } }) =>
      server.getResourceMetrics({ minutes: data.minutes }, actor),
  };
});

async function page(modulePath: string): Promise<ComponentType> {
  const module = (await import(/* @vite-ignore */ modulePath)) as {
    Route: { options: { component: ComponentType } };
  };
  return module.Route.options.component;
}
async function show(modulePath: string) {
  const Page = await page(modulePath);
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <Page />
    </QueryClientProvider>,
  );
}

describe.skipIf(!enabled)("Lovable's pages rendering the live FastAPI backend", () => {
  const api = createIncidentGptClient();

  beforeEach(() => {
    window.history.replaceState({}, "", "/");
    sessionStorage.clear();
    route.params = {};
  });
  afterEach(() => cleanup());

  it("the incident list shows the incidents the backend actually has", async () => {
    const oracle = await api.listIncidents({ limit: 200, state: "all", dedupe: true });
    expect(oracle.items.length).toBeGreaterThan(0);

    const { container } = await show("@/routes/_authenticated/incidents.index");
    await screen.findByText(/live · updated/i, {}, { timeout: 15_000 });

    // Every incident the API returned is on screen, by id, linking to its own page.
    const hrefs = screen.getAllByRole("link").map((a) => a.getAttribute("href"));
    expect(hrefs).toEqual(oracle.items.map((item) => `/incidents/${item.incident_id}`));
    for (const item of oracle.items) {
      expect(container.textContent).toContain(item.incident_id);
    }
    // Active/past counts are the backend's own, and nothing is called resolved or demo.
    const active = oracle.items.filter((item) => item.state === "active").length;
    if (active > 0) expect(screen.getAllByText("Active")).toHaveLength(active);
    expect(container.textContent).not.toMatch(/resolved|mitigated|demo data/i);
    console.log(
      `[live] incident list rendered ${oracle.items.length} real incidents ` +
        `(${active} active, ${oracle.items.length - active} past); first: ${oracle.items[0]!.incident_id}`,
    );
  });

  it("an investigation page shows what the backend says about that incident", async () => {
    const list = await api.listIncidents({ limit: 200, state: "all", dedupe: true });
    const target = list.items.find((item) => item.top_category) ?? list.items[0]!;
    const oracle = await api.getIncident(target.incident_id);
    route.params = { id: target.incident_id };

    const { container } = await show("@/routes/_authenticated/incidents.$id");
    expect(
      await screen.findByText(oracle.narrative.headline, {}, { timeout: 15_000 }),
    ).toBeTruthy();

    expect(screen.getByText(oracle.narrative.verdict.summary)).toBeTruthy();
    expect(container.textContent).toContain(oracle.summary.incident_id);
    if (oracle.scope?.pod) expect(container.textContent).toContain(oracle.scope.pod);
    if (oracle.correlation?.hypotheses[0]) {
      expect(
        screen.getAllByText(oracle.correlation.hypotheses[0].hypothesis_score.toFixed(2)).length,
      ).toBeGreaterThan(0);
    }
    if (oracle.snapshot)
      expect(container.textContent).toContain(oracle.snapshot.evidence_snapshot_id);
    // The investigation graph draws this incident's own stages from the API's own data.
    const region = screen.getByRole("region", { name: "Investigation pipeline graph" });
    expect(region.querySelectorAll("[data-node]")).toHaveLength(18);
    expect(region.querySelector('[data-node="incident_scope"]')?.textContent ?? "").toContain(
      oracle.scope?.pod ?? "not yet resolved",
    );
    const top = oracle.correlation?.top_category;
    const diagnosis = region.querySelector('[data-node="diagnosis"]');
    expect(diagnosis?.getAttribute("data-status")).toBe(
      !oracle.correlation ? "pending" : top ? "complete" : "abstained",
    );
    // The five remediation stages show what the backend reported, word for word; against a
    // backend that does not report them (an older one) they are unavailable, never guessed.
    const reported = oracle.remediation;
    const stages = [
      ["remediation_plan", "plan"],
      ["policy_check", "policy"],
      ["approval", "approval"],
      ["execute", "execution"],
      ["verify", "verification"],
    ] as const;
    for (const [id, key] of stages) {
      const node = region.querySelector(`[data-node="${id}"]`);
      expect(node?.getAttribute("data-status"), id).toBe(
        reported ? reported[key].status : "unavailable",
      );
      for (const line of reported?.[key].lines ?? []) {
        expect(node?.textContent ?? "", id).toContain(line);
      }
    }
    expect(container.textContent).not.toMatch(/resolved|mitigated|demo data/i);
    expect(screen.queryByRole("button", { name: /approve|reject|execute/i })).toBeNull();
    console.log(
      `[live] investigation rendered for ${target.incident_id}: "${oracle.narrative.headline}"`,
    );
  });

  it("the dashboard shows the backend's own counts, status and latest active incident's events", async () => {
    const oracle = await api.listIncidents({ limit: 200, state: "all", dedupe: true });
    const { container } = await show("@/routes/_authenticated/dashboard");
    await screen.findByText(/live · updated/i, {}, { timeout: 15_000 });
    expect(screen.getByText("Active incidents").nextElementSibling?.textContent).toBe(
      String(oracle.counts.active),
    );
    expect(screen.getByText(new RegExp(`^${oracle.counts.past} past`))).toBeTruthy();
    expect(screen.getByText(/db ok/)).toBeTruthy(); // the backend's database
    // The system status comes from the cluster's own node and workload statuses, or is Unknown.
    const infrastructure = await api.getInfrastructure();
    const statuses = infrastructure.topology?.nodes.map((n) => n.status);
    const expected = !statuses
      ? "Unknown"
      : statuses.includes("critical")
        ? "Critical"
        : statuses.includes("degraded")
          ? "Degraded"
          : "Healthy";
    expect(screen.getByText("System").nextElementSibling?.textContent).toBe(expected);
    expect(container.textContent).not.toMatch(/resolved|mitigated|demo data/i);
    const latestActive = oracle.items.find((item) => item.state === "active");
    if (latestActive) {
      const events = await api.listIncidentEvents(latestActive.incident_id);
      expect(await screen.findByText("Incident detected", {}, { timeout: 15_000 })).toBeTruthy();
      expect(events.items.at(0)?.event_type).toBe("detected");
    }
    console.log(
      `[live] dashboard system status ${expected}; ` +
        `dashboard rendered counts active=${oracle.counts.active} past=${oracle.counts.past}` +
        `${latestActive ? ` and the activity of ${latestActive.incident_id}` : ""}`,
    );
  });

  it("the infrastructure page shows the cluster's own nodes, workloads, health counts and series", async () => {
    const infrastructure = await api.getInfrastructure();
    const metrics = await api.getResourceMetrics({ minutes: 30 });
    const { container } = await show("@/routes/_authenticated/infrastructure");
    await screen.findByText(/live · updated/i, {}, { timeout: 15_000 });

    if (infrastructure.topology) {
      for (const node of infrastructure.topology.nodes) {
        expect(screen.getAllByText(node.name).length).toBeGreaterThan(0);
      }
    } else {
      expect(screen.getAllByText("Cluster topology").length).toBeGreaterThan(0);
    }
    if (infrastructure.kube) {
      expect(await screen.findByText(`${infrastructure.kube.pods.running} running`)).toBeTruthy();
      expect(screen.getByText(`${infrastructure.kube.nodes.ready} ready`)).toBeTruthy();
    }
    // A chart is drawn only where the backend gave a series; otherwise the panel says so.
    const charts = [metrics.cpu, metrics.memory].filter(Boolean).length;
    expect(screen.queryAllByText(/average of nodes/)).toHaveLength(charts);
    expect(container.textContent).not.toMatch(/demo data|kind-demo|38 running/i);
    console.log(
      `[live] infrastructure rendered ${infrastructure.topology?.nodes.length ?? 0} topology nodes, ` +
        `kube=${infrastructure.kube ? "yes" : "unavailable"}, cpu=${metrics.cpu ? "yes" : "unavailable"}, ` +
        `memory=${metrics.memory ? "yes" : "unavailable"}, network=${metrics.network ? "yes" : "unavailable"}`,
    );
  });
});
