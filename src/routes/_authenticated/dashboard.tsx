import { createFileRoute, Link } from "@tanstack/react-router";
import { fixtures } from "@/lib/incidentgpt/fixtures";
import { useViewData } from "@/lib/incidentgpt/data-mode";
import { HealthDot, Meter, PageHeader, Panel, SeverityBadge, StatCard, StatusBadge, relTime } from "@/components/monitoring/primitives";
import { TimeSeriesChart } from "@/components/monitoring/charts";
import { ViewGate, pageHead } from "@/components/monitoring/view-gate";
import type { Severity } from "@/lib/incidentgpt/contracts";

export const Route = createFileRoute("/_authenticated/dashboard")({
  head: () => pageHead("Operations overview", "System health, active incidents, resource usage and service status across your Kubernetes clusters."),
  component: Dashboard,
});

function Dashboard() {
  const view = useViewData(fixtures.overview);
  const demo = view.status === "fixture";
  return (
    <div className="h-full overflow-y-auto">
      <div className="mx-auto max-w-7xl space-y-5 p-4 md:p-6">
        <PageHeader title="Operations overview" subtitle="Last 4 hours across all connected clusters" />
        <ViewGate view={view}>
          {(d) => (
            <>
              <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
                <StatCard label="Health score" value={`${d.healthScore}/100`} tone={d.healthScore < 80 ? "warn" : "ok"}><Meter value={100 - d.healthScore} className="mt-3" /></StatCard>
                <StatCard label="Active incidents" value={d.activeIncidents} tone={d.activeIncidents ? "danger" : "ok"} hint={<SevBreakdown c={d.severityCounts} />} />
                <StatCard label="Resolved (24h)" value={d.resolved24h} tone="ok" />
                <StatCard label="MTTR" value={d.mttrMinutes != null ? `${d.mttrMinutes}m` : "—"} hint="Mean time to resolve, 7d" />
              </div>
              <div className="grid gap-4 lg:grid-cols-2">
                <Panel title="CPU & memory utilization" demo={demo}><TimeSeriesChart series={[d.cpu, d.memory]} /></Panel>
                <Panel title="Network throughput" demo={demo}><TimeSeriesChart series={[d.networkIn, d.networkOut]} /></Panel>
              </div>
              <div className="grid gap-4 lg:grid-cols-3">
                <Panel title="Recent incidents" demo={demo} className="lg:col-span-2" action={<Link to="/incidents" className="text-xs text-primary hover:underline">View all</Link>}>
                  <ul className="-my-2 divide-y">
                    {d.recentIncidents.map((i) => (
                      <li key={i.id}>
                        <Link to="/incidents/$id" params={{ id: i.id }} className="flex items-center gap-3 rounded py-2.5 hover:bg-muted/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
                          <SeverityBadge severity={i.severity} />
                          <div className="min-w-0 flex-1">
                            <div className="truncate text-sm">{i.title}</div>
                            <div className="font-mono text-[11px] text-muted-foreground">{i.id} · {i.cluster}/{i.namespace}</div>
                          </div>
                          <StatusBadge status={i.status} />
                          <span className="hidden w-16 text-right font-mono text-xs text-muted-foreground sm:block">{relTime(i.startedAt)}</span>
                        </Link>
                      </li>
                    ))}
                  </ul>
                </Panel>
                <Panel title="Clusters" demo={demo}>
                  <ul className="space-y-3">
                    {d.clusters.map((c) => (
                      <li key={c.name} className="flex items-center justify-between text-sm">
                        <span className="flex items-center gap-2"><HealthDot health={c.health} />{c.name}</span>
                        <span className="font-mono text-xs text-muted-foreground">{c.nodesReady}/{c.nodes} nodes · {c.pods} pods</span>
                      </li>
                    ))}
                  </ul>
                </Panel>
              </div>
              <Panel title="Service health" demo={demo}>
                <ServiceTable services={d.services} />
              </Panel>
            </>
          )}
        </ViewGate>
      </div>
    </div>
  );
}

function SevBreakdown({ c }: { c: Record<Severity, number> }) {
  return <span className="font-mono">{(Object.keys(c) as Severity[]).map((k) => `${k}:${c[k]}`).join("  ")}</span>;
}

export function ServiceTable({ services }: { services: { name: string; namespace: string; health: "healthy" | "degraded" | "down" | "unknown"; errorRate: number; p95Ms: number; rps: number }[] }) {
  return (
    <div className="-mx-4 overflow-x-auto">
      <table className="w-full min-w-[520px] text-sm">
        <thead className="font-mono text-[10px] uppercase tracking-wider text-muted-foreground">
          <tr className="text-left"><th className="px-4 py-2 font-normal">Service</th><th className="font-normal">Status</th><th className="text-right font-normal">Error rate</th><th className="text-right font-normal">p95</th><th className="px-4 text-right font-normal">Req/s</th></tr>
        </thead>
        <tbody className="divide-y">
          {services.map((s) => (
            <tr key={s.name}>
              <td className="px-4 py-2"><div>{s.name}</div><div className="font-mono text-[11px] text-muted-foreground">{s.namespace}</div></td>
              <td><HealthDot health={s.health} label /></td>
              <td className={`text-right font-mono tabular-nums ${s.errorRate > 5 ? "text-destructive" : ""}`}>{s.errorRate.toFixed(1)}%</td>
              <td className="text-right font-mono tabular-nums">{s.p95Ms} ms</td>
              <td className="px-4 text-right font-mono tabular-nums">{s.rps}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
