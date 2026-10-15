import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";
import { KubeHealthPanel, Panel, TopologyPanel } from "@/components/dashboard/panels";
import { NetworkChart, ResourceChart } from "@/components/dashboard/charts";
import { DemoBanner, TelemetryUnavailable } from "@/components/dashboard/demo-banner";
import { DEMO_TELEMETRY } from "@/lib/dashboard/demo-data";

export const Route = createFileRoute("/_authenticated/infrastructure")({
  validateSearch: z.object({ demo: z.boolean().optional() }),
  head: () => ({
    meta: [
      { title: "Infrastructure — incidentGPT" },
      { name: "description", content: "Clusters, nodes, services and resource usage." },
      { property: "og:title", content: "Infrastructure — incidentGPT" },
      { property: "og:description", content: "Clusters, nodes, services and resource usage." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: Infrastructure,
});

function Infrastructure() {
  const { demo } = Route.useSearch();
  const t = demo ? DEMO_TELEMETRY : null;
  const none = <TelemetryUnavailable demoTo="/infrastructure" />;
  return (
    <div className="h-full overflow-y-auto">
      {demo && <DemoBanner exitTo="/infrastructure" />}
      <div className="mx-auto max-w-[1400px] space-y-4 px-4 py-6 sm:px-6">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Infrastructure</h1>
          <p className="text-sm text-muted-foreground">Clusters, nodes and services as reported by the data source.</p>
        </div>
        <div className="grid gap-4 lg:grid-cols-2">
          <Panel title="Topology">{t ? <TopologyPanel topology={t.topology} /> : none}</Panel>
          <Panel title="Kubernetes health">{t ? <KubeHealthPanel k={t.kube} /> : none}</Panel>
        </div>
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          <Panel title="CPU">{t ? <ResourceChart series={t.cpu} label="CPU" /> : none}</Panel>
          <Panel title="Memory">{t ? <ResourceChart series={t.memory} label="Memory" /> : none}</Panel>
          <Panel title="Network">{t ? <NetworkChart series={t.network} /> : none}</Panel>
        </div>
      </div>
    </div>
  );
}
