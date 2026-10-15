import { createFileRoute } from "@tanstack/react-router";
import { KubeHealthPanel, TopologyPanel } from "@/components/dashboard/panels";
import { NetworkChart, ResourceChart } from "@/components/dashboard/charts";
import { DemoBadge, Panel, Unavailable } from "@/components/monitoring/primitives";
import { pageHead } from "@/components/monitoring/view-gate";
import { useInfrastructureView } from "@/lib/incidentgpt/source";

export const Route = createFileRoute("/_authenticated/infrastructure")({
  head: () =>
    pageHead(
      "Infrastructure",
      "Clusters, nodes, services and resource usage, where the IncidentGPT backend provides them.",
    ),
  component: Infrastructure,
});

function Infrastructure() {
  // The backend has no cluster / node / service / resource / topology API yet, so live mode
  // has no source and every panel says so. Only explicit fixture mode shows (demo) data.
  const view = useInfrastructureView();
  const demo = view.status === "fixture";
  const t = view.status === "fixture" ? view.data : null;
  return (
    <div className="h-full overflow-y-auto">
      <div className="mx-auto max-w-[1400px] space-y-4 px-4 py-6 sm:px-6">
        <div className="flex flex-wrap items-end justify-between gap-2">
          <div>
            <h1 className="text-2xl font-semibold tracking-tight">Infrastructure</h1>
            <p className="text-sm text-muted-foreground">
              Clusters, nodes and services as reported by the data source.
            </p>
          </div>
          {demo && <DemoBadge />}
        </div>
        {!demo && (
          <p className="rounded-md border border-dashed px-3 py-2 text-xs text-muted-foreground">
            The IncidentGPT backend does not provide cluster, node, service, resource or topology
            data yet. Nothing here is estimated or simulated.
          </p>
        )}
        <div className="grid gap-4 lg:grid-cols-2">
          <Panel title="Topology" demo={demo}>
            {t ? <TopologyPanel topology={t.topology} /> : <Unavailable what="Cluster topology" />}
          </Panel>
          <Panel title="Kubernetes health" demo={demo}>
            {t ? <KubeHealthPanel k={t.kube} /> : <Unavailable what="Kubernetes health" />}
          </Panel>
        </div>
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          <Panel title="CPU" demo={demo}>
            {t ? (
              <ResourceChart series={t.cpu} label="CPU" />
            ) : (
              <Unavailable what="CPU utilization" />
            )}
          </Panel>
          <Panel title="Memory" demo={demo}>
            {t ? (
              <ResourceChart series={t.memory} label="Memory" />
            ) : (
              <Unavailable what="Memory utilization" />
            )}
          </Panel>
          <Panel title="Network" demo={demo}>
            {t ? <NetworkChart series={t.network} /> : <Unavailable what="Network throughput" />}
          </Panel>
        </div>
      </div>
    </div>
  );
}
