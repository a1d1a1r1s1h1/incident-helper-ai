import { createFileRoute, Link } from "@tanstack/react-router";
import { ArrowRight } from "lucide-react";
import {
  ActivityFeed,
  EmptyState,
  IncidentsPanel,
  KubeHealthPanel,
  SystemHealthBar,
  TopologyPanel,
  type SystemOverview,
} from "@/components/dashboard/panels";
import { NetworkChart, ResourceChart } from "@/components/dashboard/charts";
import { DemoBadge, LiveBadge, Panel, Unavailable } from "@/components/monitoring/primitives";
import { ViewGate, pageHead } from "@/components/monitoring/view-gate";
import type { DashboardSnapshot, HealthStatus } from "@/lib/incidentgpt/contracts";
import { useDashboardView } from "@/lib/incidentgpt/source";

export const Route = createFileRoute("/_authenticated/dashboard")({
  head: () =>
    pageHead(
      "Operations dashboard",
      "Incidents and pipeline activity reported by the IncidentGPT backend, with the sections it does not provide marked unavailable.",
    ),
  component: Dashboard,
});

const NOT_READ = "The backend could not read this from Prometheus just now.";

/**
 * The system status is only ever as good as the data behind it. It comes from the real node
 * and workload statuses in the topology; without them it is "unknown". It never claims
 * "healthy" (or "degraded") from incidents alone.
 */
function systemStatus(d: DashboardSnapshot): HealthStatus {
  const nodes = d.telemetry?.topology?.nodes;
  if (!nodes) return "unknown";
  if (nodes.some((n) => n.status === "critical")) return "critical";
  if (nodes.some((n) => n.status === "degraded")) return "degraded";
  return "healthy";
}

function overviewOf(d: DashboardSnapshot, fetchedAt: string | null): SystemOverview {
  const t = d.telemetry;
  // The backend has no severity: only count critical incidents if the data carries one.
  const hasSeverity = d.recentIncidents.some((i) => i.severity !== null);
  return {
    status: systemStatus(d),
    // The status says nothing about incidents: it is the readiness of the nodes and workloads only.
    statusBasis: t?.topology ? "nodes & workloads" : null,
    backend: fetchedAt ? "connected" : "demo",
    activeIncidents: d.activeIncidents,
    pastIncidents: d.pastIncidents,
    activeWindowMinutes: d.activeWindowMinutes,
    database: d.database,
    criticalIncidents: hasSeverity
      ? d.recentIncidents.filter((i) => i.state === "active" && i.severity === "sev1").length
      : null,
    services: t?.kube?.services ?? null,
    clusters:
      t && t.clusters.length > 0
        ? { available: t.clusters.filter((c) => c.available).length, total: t.clusters.length }
        : null,
    lastRefresh: fetchedAt ?? t?.asOf ?? null,
  };
}

function Dashboard() {
  const view = useDashboardView();
  return (
    <div className="h-full overflow-y-auto">
      <div className="mx-auto max-w-[1400px] space-y-4 px-4 py-6 sm:px-6">
        <div className="flex flex-wrap items-end justify-between gap-2">
          <div>
            <h1 className="text-2xl font-semibold tracking-tight">Operations</h1>
            <p className="text-sm text-muted-foreground">
              Incidents and pipeline activity; cluster health where the backend provides it.
            </p>
          </div>
          {view.status === "fixture" ? (
            <DemoBadge />
          ) : view.status === "live" ? (
            <LiveBadge fetchedAt={view.fetchedAt} />
          ) : null}
        </div>
        <ViewGate view={view}>
          {(d) => (
            <DashboardBody
              d={d}
              fetchedAt={view.status === "live" ? view.fetchedAt : null}
              demo={view.status === "fixture"}
            />
          )}
        </ViewGate>
      </div>
    </div>
  );
}

function DashboardBody({
  d,
  fetchedAt,
  demo,
}: {
  d: DashboardSnapshot;
  fetchedAt: string | null;
  demo: boolean;
}) {
  const t = d.telemetry;
  return (
    <>
      <SystemHealthBar o={overviewOf(d, fetchedAt)} />
      <div className="grid gap-4 lg:grid-cols-3">
        <Panel
          title="Incidents"
          demo={demo}
          className="lg:col-span-2"
          action={
            <Link
              to="/incidents"
              className="flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground"
            >
              All <ArrowRight className="size-3" />
            </Link>
          }
        >
          <IncidentsPanel items={d.recentIncidents} />
        </Panel>
        <Panel title="Activity" demo={demo}>
          {d.activity ? (
            <ActivityFeed events={d.activity} />
          ) : d.activeIncidents > 0 ? (
            <Unavailable
              what="Pipeline activity"
              note="The latest active incident's events could not be loaded."
            />
          ) : (
            <EmptyState
              title="No active incident"
              hint="Activity shows the recorded events of the latest active incident."
            />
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
        <Panel title="Network" demo={demo} className="md:col-span-2 xl:col-span-1">
          {t?.network ? (
            <NetworkChart series={t.network} />
          ) : (
            <Unavailable what="Network throughput" note={NOT_READ} />
          )}
        </Panel>
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <Panel title="Kubernetes health" demo={demo}>
          {t?.kube ? (
            <KubeHealthPanel k={t.kube} />
          ) : (
            <Unavailable what="Kubernetes health" note={NOT_READ} />
          )}
        </Panel>
        <Panel
          title="Infrastructure"
          demo={demo}
          action={
            <Link
              to="/infrastructure"
              className="flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground"
            >
              Expand <ArrowRight className="size-3" />
            </Link>
          }
        >
          {t?.topology ? (
            <TopologyPanel topology={t.topology} />
          ) : (
            <Unavailable what="Cluster topology" note={NOT_READ} />
          )}
        </Panel>
      </div>
    </>
  );
}
