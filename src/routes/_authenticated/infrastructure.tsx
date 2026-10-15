import { createFileRoute } from "@tanstack/react-router";
import { fixtures } from "@/lib/incidentgpt/fixtures";
import { useViewData } from "@/lib/incidentgpt/data-mode";
import { HealthDot, Meter, PageHeader, Panel } from "@/components/monitoring/primitives";
import { TopologyMap } from "@/components/monitoring/investigation";
import { ViewGate, pageHead } from "@/components/monitoring/view-gate";
import { ServiceTable } from "@/components/monitoring/service-table";

export const Route = createFileRoute("/_authenticated/infrastructure")({
  head: () => pageHead("Infrastructure", "Kubernetes clusters, node health, services and dependency topology."),
  component: Infrastructure,
});

function Infrastructure() {
  const view = useViewData(fixtures.infrastructure);
  const demo = view.status === "fixture";
  return (
    <div className="h-full overflow-y-auto">
      <div className="mx-auto max-w-7xl space-y-5 p-4 md:p-6">
        <PageHeader title="Infrastructure" subtitle="Clusters, nodes, services and how they depend on each other" />
        <ViewGate view={view}>
          {(d) => (
            <>
              <div className="grid gap-3 md:grid-cols-3">
                {d.clusters.map((c) => (
                  <div key={c.name} className="rounded-lg border bg-card p-4">
                    <div className="flex items-center justify-between"><span className="font-medium">{c.name}</span><HealthDot health={c.health} label /></div>
                    <div className="mt-1 font-mono text-[11px] text-muted-foreground">{c.region} · {c.version}</div>
                    <div className="mt-3 grid grid-cols-2 gap-2 text-xs">
                      <div><div className="text-muted-foreground">Nodes ready</div><div className="font-mono text-base">{c.nodesReady}/{c.nodes}</div></div>
                      <div><div className="text-muted-foreground">Pods</div><div className="font-mono text-base">{c.pods}</div></div>
                    </div>
                  </div>
                ))}
              </div>
              <Panel title="Nodes" demo={demo}>
                <div className="-mx-4 overflow-x-auto">
                  <table className="w-full min-w-[640px] text-sm">
                    <thead className="font-mono text-[10px] uppercase tracking-wider text-muted-foreground">
                      <tr className="text-left"><th className="px-4 py-2 font-normal">Node</th><th className="font-normal">Status</th><th className="w-40 font-normal">CPU</th><th className="w-40 font-normal">Memory</th><th className="px-4 text-right font-normal">Pods</th></tr>
                    </thead>
                    <tbody className="divide-y">
                      {d.nodes.map((n) => (
                        <tr key={n.name}>
                          <td className="px-4 py-2"><div className="font-mono text-xs">{n.name}</div><div className="text-[11px] text-muted-foreground">{n.cluster}</div></td>
                          <td><HealthDot health={n.health} label /></td>
                          <td className="pr-4"><div className="flex items-center gap-2"><Meter value={n.cpu} /><span className="w-9 font-mono text-xs">{n.cpu}%</span></div></td>
                          <td className="pr-4"><div className="flex items-center gap-2"><Meter value={n.memory} /><span className="w-9 font-mono text-xs">{n.memory}%</span></div></td>
                          <td className="px-4 text-right font-mono text-xs">{n.pods}/{n.podCapacity}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </Panel>
              <div className="grid gap-4 lg:grid-cols-2">
                <Panel title="Services" demo={demo}><ServiceTable services={d.services} /></Panel>
                <Panel title="Dependency topology" demo={demo}><TopologyMap graph={d.topology} /></Panel>
              </div>
            </>
          )}
        </ViewGate>
      </div>
    </div>
  );
}
