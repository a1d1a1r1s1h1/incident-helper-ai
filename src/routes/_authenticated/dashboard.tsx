import { createFileRoute, Link } from "@tanstack/react-router";
import { z } from "zod";
import { ArrowRight } from "lucide-react";
import { LoadError, SourceBanner } from "@/components/incidents/data-state";
import {
  ActivityFeed,
  EmptyState,
  IncidentsPanel,
  KubeHealthPanel,
  Panel,
  PanelSkeleton,
  stageLabel,
  SystemHealthBar,
  TopologyPanel,
  type SystemOverview,
} from "@/components/dashboard/panels";
import { NetworkChart, ResourceChart } from "@/components/dashboard/charts";
import { DemoBanner, TelemetryUnavailable } from "@/components/dashboard/demo-banner";
import { DEMO_ACTIVITY, DEMO_INCIDENTS, DEMO_TELEMETRY } from "@/lib/dashboard/demo-data";
import type { ActivityEvent, DashboardIncident } from "@/lib/dashboard/contracts";
import { useIncidentEvents, useIncidents } from "@/lib/incidentgpt/hooks";
import type { ApiSuccess, IncidentList, IncidentSummary } from "@/lib/incidentgpt/schemas";

export const Route = createFileRoute("/_authenticated/dashboard")({
  validateSearch: z.object({ demo: z.boolean().optional() }),
  head: () => ({
    meta: [
      { title: "Operations dashboard — incidentGPT" },
      { name: "description", content: "Kubernetes health, active incidents and pipeline activity at a glance." },
      { property: "og:title", content: "Operations dashboard — incidentGPT" },
      { property: "og:description", content: "Kubernetes health, active incidents and pipeline activity at a glance." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: Dashboard,
});

function toRow(s: IncidentSummary): DashboardIncident {
  return {
    id: s.incident_id,
    title: s.failure_family?.replaceAll("_", " ") ?? s.fingerprint,
    workload: s.workload,
    namespace: null,
    cluster: null,
    severity: null, // not in the backend contract yet
    state: s.state,
    stage: s.pipeline_stage,
    rootCause: s.abstained ? "abstained" : s.top_category,
    detectedAt: s.detected_at,
  };
}

function Dashboard() {
  const { demo } = Route.useSearch();
  return demo ? <DemoDashboard /> : <LiveDashboard />;
}

function Layout({ overview, incidents, activity, telemetry, banner }: {
  overview: React.ReactNode; incidents: React.ReactNode; activity: React.ReactNode;
  telemetry: { cpu: React.ReactNode; mem: React.ReactNode; net: React.ReactNode; kube: React.ReactNode; topo: React.ReactNode };
  banner?: React.ReactNode;
}) {
  return (
    <div className="h-full overflow-y-auto">
      {banner}
      <div className="mx-auto max-w-[1400px] space-y-4 px-4 py-6 sm:px-6">
        <div className="flex flex-wrap items-end justify-between gap-2">
          <div>
            <h1 className="text-2xl font-semibold tracking-tight">Operations</h1>
            <p className="text-sm text-muted-foreground">Cluster health, incidents and pipeline activity.</p>
          </div>
        </div>
        {overview}
        <div className="grid gap-4 lg:grid-cols-3">
          <Panel title="Incidents" className="lg:col-span-2" action={<Link to="/incidents" className="flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground">All <ArrowRight className="size-3" /></Link>}>{incidents}</Panel>
          <Panel title="Activity">{activity}</Panel>
        </div>
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          <Panel title="CPU">{telemetry.cpu}</Panel>
          <Panel title="Memory">{telemetry.mem}</Panel>
          <Panel title="Network" className="md:col-span-2 xl:col-span-1">{telemetry.net}</Panel>
        </div>
        <div className="grid gap-4 lg:grid-cols-2">
          <Panel title="Kubernetes health">{telemetry.kube}</Panel>
          <Panel title="Infrastructure" action={<Link to="/infrastructure" className="flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground">Expand <ArrowRight className="size-3" /></Link>}>{telemetry.topo}</Panel>
        </div>
      </div>
    </div>
  );
}

function DemoDashboard() {
  const t = DEMO_TELEMETRY;
  const active = DEMO_INCIDENTS.filter((i) => i.state === "active");
  const overview: SystemOverview = {
    status: "degraded",
    connected: true,
    activeIncidents: active.length,
    criticalIncidents: active.filter((i) => i.severity === "critical").length,
    services: t.kube.services,
    clusters: { available: t.clusters.filter((c) => c.available).length, total: t.clusters.length },
    lastRefresh: t.asOf,
  };
  return (
    <Layout
      banner={<DemoBanner exitTo="/dashboard" />}
      overview={<SystemHealthBar o={overview} />}
      incidents={<IncidentsPanel items={DEMO_INCIDENTS} isDemo />}
      activity={<ActivityFeed events={DEMO_ACTIVITY} />}
      telemetry={{
        cpu: <ResourceChart series={t.cpu} label="CPU" />,
        mem: <ResourceChart series={t.memory} label="Memory" />,
        net: <NetworkChart series={t.network} />,
        kube: <KubeHealthPanel k={t.kube} />,
        topo: <TopologyPanel topology={t.topology} />,
      }}
    />
  );
}

function LiveActivity({ incidentId }: { incidentId: string }) {
  const q = useIncidentEvents(incidentId);
  if (q.isPending) return <PanelSkeleton />;
  if (!q.data?.ok) return <EmptyState title="Timeline unavailable" />;
  const events: ActivityEvent[] = q.data.data.items.map((e) => ({
    id: String(e.event_id), type: e.event_type, at: e.occurred_at, incidentId, label: stageLabel(e.event_type),
  }));
  return <ActivityFeed events={events} />;
}

function LiveDashboard() {
  const q = useIncidents("all");
  const r = q.data;
  const ok: ApiSuccess<IncidentList> | null = r && r.ok ? (r as ApiSuccess<IncidentList>) : null;
  const failed = !!q.error || (r && !r.ok);
  const rows = ok ? ok.data.items.map(toRow) : [];
  const latestActive = ok?.data.items.filter((i) => i.state === "active").sort((a, b) => Date.parse(b.detected_at) - Date.parse(a.detected_at))[0];

  // Never claim healthy without telemetry; incidents alone can only push the status down.
  const status: SystemOverview["status"] = !ok ? "unknown" : ok.data.counts.active > 0 ? "degraded" : "unknown";
  const overview: SystemOverview = {
    status,
    connected: !!ok,
    activeIncidents: ok ? ok.data.counts.active : null,
    criticalIncidents: null,
    services: null,
    clusters: null,
    lastRefresh: ok?.fetchedAt ?? null,
  };
  const noTelemetry = <TelemetryUnavailable demoTo="/dashboard" />;

  return (
    <Layout
      banner={ok?.source === "fixture" ? <div className="px-4 pt-4 sm:px-6"><SourceBanner source="fixture" /></div> : undefined}
      overview={
        <>
          {q.isPending ? <PanelSkeleton h="h-20" /> : <SystemHealthBar o={overview} />}
          {r && !r.ok && <LoadError error={r.error} />}
          {q.error && <LoadError error={{ kind: "forbidden", message: q.error.message }} />}
        </>
      }
      incidents={q.isPending ? <PanelSkeleton /> : failed ? <EmptyState title="Backend disconnected" hint="Incidents cannot be loaded right now." /> : <IncidentsPanel items={rows} isDemo={false} />}
      activity={latestActive ? <LiveActivity incidentId={latestActive.incident_id} /> : q.isPending ? <PanelSkeleton /> : <EmptyState title="No active incident activity" />}
      telemetry={{ cpu: noTelemetry, mem: noTelemetry, net: noTelemetry, kube: noTelemetry, topo: noTelemetry }}
    />
  );
}
