import { createFileRoute, Link } from "@tanstack/react-router";
import { useOverviewView } from "@/lib/incidentgpt/source";
import {
  DemoBadge,
  HealthDot,
  LiveBadge,
  Meter,
  PageHeader,
  Panel,
  SeverityBadge,
  StatCard,
  StatusBadge,
  Unavailable,
  relTime,
} from "@/components/monitoring/primitives";
import { TimeSeriesChart } from "@/components/monitoring/charts";
import { ViewGate, pageHead } from "@/components/monitoring/view-gate";
import { ServiceTable } from "@/components/monitoring/service-table";

export const Route = createFileRoute("/_authenticated/dashboard")({
  head: () =>
    pageHead(
      "Operations overview",
      "Incident activity reported by the IncidentGPT backend, with the sections it does not provide marked unavailable.",
    ),
  component: Dashboard,
});

function Dashboard() {
  const view = useOverviewView();
  const demo = view.status === "fixture";
  return (
    <div className="h-full overflow-y-auto">
      <div className="mx-auto max-w-7xl space-y-5 p-4 md:p-6">
        <PageHeader
          title="Operations overview"
          subtitle="Incident activity reported by the IncidentGPT backend. Sections it does not provide are marked unavailable."
          actions={
            demo ? (
              <DemoBadge />
            ) : view.status === "live" ? (
              <LiveBadge fetchedAt={view.fetchedAt} />
            ) : null
          }
        />
        <ViewGate view={view}>
          {(d) => (
            <>
              <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
                <StatCard
                  label="Health score"
                  value={d.healthScore != null ? `${d.healthScore}/100` : "—"}
                  tone={d.healthScore == null ? undefined : d.healthScore < 80 ? "warn" : "ok"}
                  hint={d.healthScore == null ? "Not measured by the backend" : undefined}
                >
                  {d.healthScore != null && <Meter value={100 - d.healthScore} className="mt-3" />}
                </StatCard>
                <StatCard
                  label="Active incidents"
                  value={d.activeIncidents}
                  tone={d.activeIncidents ? "danger" : "ok"}
                  hint={
                    d.activeWindowMinutes != null
                      ? `Seen in the last ${d.activeWindowMinutes} min`
                      : undefined
                  }
                />
                <StatCard
                  label="Past incidents"
                  value={d.pastIncidents}
                  hint="Among the most recent incidents. Not a count of fixed incidents."
                />
                <StatCard
                  label="MTTR"
                  value={d.mttrMinutes != null ? `${d.mttrMinutes}m` : "—"}
                  hint={
                    d.mttrMinutes != null
                      ? "Mean time to resolve, 7d"
                      : "Not measured: no fix is verified"
                  }
                />
              </div>
              <div className="grid gap-4 lg:grid-cols-2">
                <Panel title="CPU & memory utilization" demo={demo}>
                  {d.cpu && d.memory ? (
                    <TimeSeriesChart series={[d.cpu, d.memory]} />
                  ) : (
                    <Unavailable what="Resource utilization" />
                  )}
                </Panel>
                <Panel title="Network throughput" demo={demo}>
                  {d.networkIn && d.networkOut ? (
                    <TimeSeriesChart series={[d.networkIn, d.networkOut]} />
                  ) : (
                    <Unavailable what="Network throughput" />
                  )}
                </Panel>
              </div>
              <div className="grid gap-4 lg:grid-cols-3">
                <Panel
                  title="Recent incidents"
                  demo={demo}
                  className="lg:col-span-2"
                  action={
                    <Link to="/incidents" className="text-xs text-primary hover:underline">
                      View all
                    </Link>
                  }
                >
                  {d.recentIncidents.length === 0 ? (
                    <p className="text-sm text-muted-foreground">
                      The backend has not detected any incidents.
                    </p>
                  ) : (
                    <ul className="-my-2 divide-y">
                      {d.recentIncidents.map((i) => (
                        <li key={i.id}>
                          <Link
                            to="/incidents/$id"
                            params={{ id: i.id }}
                            className="flex items-center gap-3 rounded py-2.5 hover:bg-muted/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                          >
                            {i.severity && <SeverityBadge severity={i.severity} />}
                            <div className="min-w-0 flex-1">
                              <div className="truncate text-sm">{i.title}</div>
                              <div className="truncate font-mono text-[11px] text-muted-foreground">
                                {[i.id, [i.cluster, i.namespace].filter(Boolean).join("/")]
                                  .filter(Boolean)
                                  .join(" · ")}
                              </div>
                            </div>
                            <StatusBadge state={i.state} agedOut={i.agedOut} />
                            <span className="hidden w-16 text-right font-mono text-xs text-muted-foreground sm:block">
                              {relTime(i.startedAt)}
                            </span>
                          </Link>
                        </li>
                      ))}
                    </ul>
                  )}
                </Panel>
                <Panel title="Clusters" demo={demo}>
                  {d.clusters ? (
                    <ul className="space-y-3">
                      {d.clusters.map((c) => (
                        <li key={c.name} className="flex items-center justify-between text-sm">
                          <span className="flex items-center gap-2">
                            <HealthDot health={c.health} />
                            {c.name}
                          </span>
                          <span className="font-mono text-xs text-muted-foreground">
                            {c.nodesReady}/{c.nodes} nodes · {c.pods} pods
                          </span>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <Unavailable what="Cluster health" />
                  )}
                  {d.database && (
                    <p className="mt-3 border-t pt-3 text-xs text-muted-foreground">
                      Backend database:{" "}
                      <span className="font-mono text-foreground">{d.database}</span>
                    </p>
                  )}
                </Panel>
              </div>
              <Panel title="Service health" demo={demo}>
                {d.services ? (
                  <ServiceTable services={d.services} />
                ) : (
                  <Unavailable what="Service health" />
                )}
              </Panel>
            </>
          )}
        </ViewGate>
      </div>
    </div>
  );
}
