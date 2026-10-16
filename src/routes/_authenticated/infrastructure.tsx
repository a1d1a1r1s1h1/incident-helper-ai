import { createFileRoute } from "@tanstack/react-router";
import { KubeHealthPanel, TopologyPanel } from "@/components/dashboard/panels";
import { NetworkChart, ResourceChart } from "@/components/dashboard/charts";
import { DemoBadge, LiveBadge, Panel, Unavailable } from "@/components/monitoring/primitives";
import { ViewGate, pageHead } from "@/components/monitoring/view-gate";
import type { TelemetrySnapshot } from "@/lib/incidentgpt/contracts";
import { useInfrastructureView } from "@/lib/incidentgpt/source";

export const Route = createFileRoute("/_authenticated/infrastructure")({
  head: () =>
    pageHead(
      "Infrastructure",
      "Nodes, Kubernetes health, workload placement and resource usage, read from the cluster's Prometheus.",
    ),
  component: Infrastructure,
});

const NOT_READ = "The backend could not read this from Prometheus just now.";

function Infrastructure() {
  const view = useInfrastructureView();
  return (
    <div className="h-full overflow-y-auto">
      <div className="mx-auto max-w-[1400px] space-y-4 px-4 py-6 sm:px-6">
        <div className="flex flex-wrap items-end justify-between gap-2">
          <div>
            <h1 className="text-2xl font-semibold tracking-tight">Infrastructure</h1>
            <p className="text-sm text-muted-foreground">
              Nodes, Kubernetes health, where workloads run, and resource usage.
            </p>
          </div>
          {view.status === "fixture" ? (
            <DemoBadge />
          ) : view.status === "live" ? (
            <LiveBadge fetchedAt={view.fetchedAt} />
          ) : null}
        </div>
        <ViewGate view={view}>
          {(t) => <InfrastructureBody t={t} demo={view.status === "fixture"} />}
        </ViewGate>
      </div>
    </div>
  );
}

function InfrastructureBody({ t, demo }: { t: TelemetrySnapshot | null; demo: boolean }) {
  return (
    <>
      {t === null && (
        <p className="rounded-md border border-dashed px-3 py-2 text-xs text-muted-foreground">
          The backend is connected, but it could not read any cluster telemetry from Prometheus just
          now. Nothing here is estimated or simulated.
        </p>
      )}
      <div className="grid gap-4 lg:grid-cols-2">
        <Panel
          title={t?.namespace ? `Topology · workloads in ${t.namespace}` : "Topology"}
          demo={demo}
        >
          {t?.topology ? (
            <TopologyPanel topology={t.topology} />
          ) : (
            <Unavailable what="Cluster topology" note={NOT_READ} />
          )}
        </Panel>
        <Panel title="Kubernetes health · whole cluster" demo={demo}>
          {t?.kube ? (
            <KubeHealthPanel k={t.kube} />
          ) : (
            <Unavailable what="Kubernetes health" note={NOT_READ} />
          )}
        </Panel>
      </div>
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        <Panel title="CPU" demo={demo}>
          {t?.cpu ? (
            <ResourceChart series={t.cpu} label="CPU" />
          ) : (
            <Unavailable what="CPU utilization" note={NOT_READ} />
          )}
        </Panel>
        <Panel title="Memory" demo={demo}>
          {t?.memory ? (
            <ResourceChart series={t.memory} label="Memory" />
          ) : (
            <Unavailable what="Memory utilization" note={NOT_READ} />
          )}
        </Panel>
        <Panel title="Network" demo={demo}>
          {t?.network ? (
            <NetworkChart series={t.network} />
          ) : (
            <Unavailable what="Network throughput" note={NOT_READ} />
          )}
        </Panel>
      </div>
    </>
  );
}
