import { Link } from "@tanstack/react-router";
import type { ReactNode } from "react";
import { ChevronRight, Network, Server, Boxes } from "lucide-react";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";
import type {
  ActivityEvent,
  HealthStatus,
  IncidentSummary,
  KubeHealth,
  TelemetrySnapshot,
} from "@/lib/incidentgpt/contracts";
import { SeverityBadge, StatusBadge } from "@/components/monitoring/primitives";
import { diagnosisText } from "@/lib/incidentgpt/diagnosis";

/* ---------- primitives ---------- */

export function EmptyState({ title, hint }: { title: string; hint?: string }) {
  return (
    <div className="flex min-h-32 flex-col items-center justify-center gap-1 rounded-md border border-dashed border-border px-4 py-6 text-center">
      <p className="text-sm font-medium">{title}</p>
      {hint && <p className="max-w-sm text-xs text-muted-foreground">{hint}</p>}
    </div>
  );
}

export function PanelSkeleton({ h = "h-40" }: { h?: string }) {
  return <Skeleton className={cn("w-full", h)} />;
}

const STATUS_STYLE: Record<HealthStatus, { dot: string; text: string; label: string }> = {
  healthy: { dot: "bg-success", text: "text-success", label: "Healthy" },
  degraded: { dot: "bg-warning", text: "text-warning", label: "Degraded" },
  critical: { dot: "bg-destructive", text: "text-destructive", label: "Critical" },
  unknown: { dot: "bg-muted-foreground", text: "text-muted-foreground", label: "Unknown" },
};

export function StatusDot({ status, pulse }: { status: HealthStatus; pulse?: boolean }) {
  const s = STATUS_STYLE[status];
  return (
    <span className="relative inline-flex size-2.5" aria-hidden="true">
      {pulse && (
        <span className={cn("absolute inset-0 animate-ping rounded-full opacity-60", s.dot)} />
      )}
      <span className={cn("relative inline-flex size-2.5 rounded-full", s.dot)} />
    </span>
  );
}

export function timeSince(iso: string, now = Date.now()) {
  const s = Math.max(0, Math.round((now - Date.parse(iso)) / 1000));
  if (Number.isNaN(s)) return "—";
  if (s < 60) return `${s}s`;
  if (s < 3600) return `${Math.floor(s / 60)}m`;
  if (s < 86400) return `${Math.floor(s / 3600)}h`;
  return `${Math.floor(s / 86400)}d`;
}

/* ---------- system overview ---------- */

export type SystemOverview = {
  status: HealthStatus;
  /** What `status` is read from, shown under it, so "Healthy" is never taken to mean more than that. */
  statusBasis?: string | null;
  /** "demo" = fixture mode: no backend is involved at all. */
  backend: "connected" | "demo";
  activeIncidents: number | null;
  /** Incidents no longer recent. NOT a count of fixed incidents. */
  pastIncidents: number | null;
  activeWindowMinutes: number | null;
  database: "ok" | "unavailable" | null;
  criticalIncidents: number | null;
  services: { healthy: number; unhealthy: number } | null;
  clusters: { available: number; total: number } | null;
  lastRefresh: string | null;
};

function Stat({
  label,
  value,
  sub,
  tone,
}: {
  label: string;
  value: ReactNode;
  sub?: ReactNode;
  tone?: string;
}) {
  return (
    <div className="min-w-0 px-4 py-3">
      <div className="font-mono text-[10px] uppercase tracking-widest text-muted-foreground">
        {label}
      </div>
      <div className={cn("mt-1 truncate text-2xl font-semibold tabular-nums", tone)}>{value}</div>
      {sub && <div className="mt-0.5 truncate text-xs text-muted-foreground">{sub}</div>}
    </div>
  );
}

export function SystemHealthBar({ o }: { o: SystemOverview }) {
  const s = STATUS_STYLE[o.status];
  const dash = "—";
  return (
    <section className="hud-panel overflow-hidden rounded-lg border border-border bg-card">
      <div className="grid grid-cols-2 divide-border sm:grid-cols-3 lg:grid-cols-6 lg:divide-x [&>*]:border-b [&>*]:border-border lg:[&>*]:border-b-0">
        <div className="col-span-2 flex items-center gap-3 px-4 py-3 sm:col-span-3 lg:col-span-1">
          <StatusDot status={o.status} pulse={o.status !== "healthy" && o.status !== "unknown"} />
          <div>
            <div className="font-mono text-[10px] uppercase tracking-widest text-muted-foreground">
              System
            </div>
            <div className={cn("text-xl font-semibold", s.text)}>{s.label}</div>
            {o.statusBasis && (
              <div className="text-[11px] text-muted-foreground">{o.statusBasis}</div>
            )}
          </div>
        </div>
        <Stat
          label="Active incidents"
          value={o.activeIncidents ?? dash}
          tone={o.activeIncidents ? "text-warning" : undefined}
          sub={
            o.pastIncidents !== null
              ? `${o.pastIncidents} past${o.activeWindowMinutes ? ` · active = last ${o.activeWindowMinutes} min` : ""}`
              : undefined
          }
        />
        <Stat
          label="Critical"
          value={o.criticalIncidents ?? dash}
          tone={o.criticalIncidents ? "text-destructive" : undefined}
          sub={o.criticalIncidents === null ? "severity not provided" : undefined}
        />
        <Stat
          label="Services"
          value={
            o.services ? `${o.services.healthy}/${o.services.healthy + o.services.unhealthy}` : dash
          }
          sub={o.services ? `${o.services.unhealthy} unhealthy` : "no telemetry"}
        />
        <Stat
          label="Clusters up"
          value={o.clusters ? `${o.clusters.available}/${o.clusters.total}` : dash}
          sub={o.clusters ? undefined : "no telemetry"}
        />
        <div className="px-4 py-3">
          <div className="font-mono text-[10px] uppercase tracking-widest text-muted-foreground">
            Backend
          </div>
          <div className="mt-1.5 flex items-center gap-2 text-sm">
            <StatusDot status={o.backend === "connected" ? "healthy" : "unknown"} />
            {o.backend === "connected" ? "Connected" : "Demo data"}
          </div>
          <div className="mt-1 font-mono text-[11px] text-muted-foreground">
            {o.lastRefresh
              ? `refreshed ${new Date(o.lastRefresh).toISOString().slice(11, 19)} UTC`
              : "never refreshed"}
            {o.database ? ` · db ${o.database}` : ""}
          </div>
        </div>
      </div>
    </section>
  );
}

/* ---------- incidents ---------- */

const SEVERITY_ORDER: Record<string, number> = { sev1: 0, sev2: 1, sev3: 2, sev4: 3 };

/** Active incidents first, then by severity where there is one, then newest. */
export function IncidentsPanel({ items }: { items: IncidentSummary[] }) {
  const now = Date.now();
  if (items.length === 0)
    return <EmptyState title="No incidents" hint="The backend has not detected any incidents." />;
  const sorted = [...items].sort(
    (a, b) =>
      (a.state === "active" ? 0 : 1) - (b.state === "active" ? 0 : 1) ||
      (SEVERITY_ORDER[a.severity ?? ""] ?? 9) - (SEVERITY_ORDER[b.severity ?? ""] ?? 9) ||
      Date.parse(b.startedAt) - Date.parse(a.startedAt),
  );
  return (
    <ul className="-m-4 divide-y divide-border">
      {sorted.map((i) => (
        <li key={i.id}>
          <Link
            to="/incidents/$id"
            params={{ id: i.id }}
            className="group flex items-center gap-3 px-4 py-3 transition-colors hover:bg-accent/40"
            aria-label={`Investigate ${i.title}`}
          >
            <span
              className={cn(
                "w-0.5 self-stretch rounded-full",
                i.severity === "sev1" ? "bg-destructive" : "bg-transparent",
              )}
              aria-hidden="true"
            />
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                {i.severity && <SeverityBadge severity={i.severity} />}
                <span className="truncate text-sm font-medium">{i.title}</span>
                <StatusBadge state={i.state} agedOut={i.agedOut} />
              </div>
              <div className="mt-1 flex flex-wrap gap-x-3 gap-y-0.5 font-mono text-[11px] text-muted-foreground">
                <span>{i.service ?? "—"}</span>
                <span>ns:{i.namespace ?? "—"}</span>
                <span>cl:{i.cluster ?? "—"}</span>
                <span>stage:{i.stage}</span>
                <span className={i.rootCauseSummary ? "text-foreground" : undefined}>
                  cause:{diagnosisText(i, "dashboard")}
                </span>
              </div>
            </div>
            <div className="shrink-0 text-right font-mono text-[11px] text-muted-foreground">
              <div>{timeSince(i.startedAt, now)} ago</div>
              <div className="hidden sm:block">{i.startedAt.slice(11, 16)} UTC</div>
            </div>
            <ChevronRight className="size-4 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5" />
          </Link>
        </li>
      ))}
    </ul>
  );
}

/* ---------- kubernetes health ---------- */

function Bar({ parts }: { parts: { v: number; cls: string; label: string }[] }) {
  const total = parts.reduce((s, p) => s + p.v, 0) || 1;
  return (
    <div className="flex h-1.5 overflow-hidden rounded-full bg-muted">
      {parts.map((p) => (
        <div
          key={p.label}
          className={p.cls}
          style={{ width: `${(p.v / total) * 100}%` }}
          title={`${p.label}: ${p.v}`}
        />
      ))}
    </div>
  );
}

export function KubeHealthPanel({ k }: { k: KubeHealth }) {
  const rows = [
    {
      name: "Pods",
      parts: [
        { v: k.pods.running, cls: "bg-success", label: "running" },
        { v: k.pods.pending, cls: "bg-primary", label: "pending" },
        { v: k.pods.restarting, cls: "bg-warning", label: "restarting" },
        { v: k.pods.failed, cls: "bg-destructive", label: "failed" },
      ],
    },
    {
      name: "Nodes",
      parts: [
        { v: k.nodes.ready, cls: "bg-success", label: "ready" },
        { v: k.nodes.notReady, cls: "bg-destructive", label: "not ready" },
      ],
    },
    {
      name: "Deployments",
      parts: [
        { v: k.deployments.available, cls: "bg-success", label: "available" },
        { v: k.deployments.degraded, cls: "bg-warning", label: "degraded" },
      ],
    },
    ...(k.services
      ? [
          {
            name: "Services",
            parts: [
              { v: k.services.healthy, cls: "bg-success", label: "healthy" },
              { v: k.services.unhealthy, cls: "bg-destructive", label: "unhealthy" },
            ],
          },
        ]
      : []),
  ];
  return (
    <div className="space-y-4">
      {rows.map((r) => (
        <div key={r.name}>
          <div className="mb-1.5 flex items-baseline justify-between gap-2">
            <span className="text-sm">{r.name}</span>
            <span className="flex flex-wrap justify-end gap-x-2 font-mono text-[11px] text-muted-foreground">
              {r.parts.map((p) => (
                <span key={p.label}>
                  {p.v} {p.label}
                </span>
              ))}
            </span>
          </div>
          <Bar parts={r.parts} />
        </div>
      ))}
    </div>
  );
}

/* ---------- topology ---------- */

const KIND_ICON = { cluster: Boxes, node: Server, service: Network };

export function TopologyPanel({
  topology,
}: {
  topology: NonNullable<TelemetrySnapshot["topology"]>;
}) {
  const byId = new Map(topology.nodes.map((n) => [n.id, n]));
  const children = (id: string) =>
    topology.edges
      .filter((e) => e.from === id)
      .map((e) => byId.get(e.to))
      .filter((n): n is NonNullable<typeof n> => !!n);
  const targets = new Set(topology.edges.map((e) => e.to));
  const roots = topology.nodes.filter((n) => !targets.has(n.id));
  if (topology.nodes.length === 0) return <EmptyState title="No topology reported" />;

  const render = (
    n: (typeof topology.nodes)[number],
    depth: number,
    seen: Set<string>,
  ): ReactNode => {
    if (seen.has(n.id)) return null;
    const next = new Set(seen).add(n.id);
    const Icon = KIND_ICON[n.kind];
    return (
      <li key={`${n.id}-${depth}`}>
        <div
          className="flex items-center gap-2 rounded px-2 py-1 hover:bg-accent/40"
          style={{ paddingLeft: depth * 16 + 8 }}
        >
          <Icon className="size-3.5 text-muted-foreground" />
          <span className="font-mono text-xs">{n.name}</span>
          <span className="font-mono text-[10px] uppercase text-muted-foreground">{n.kind}</span>
          <span className="ml-auto flex items-center gap-1.5 font-mono text-[10px] uppercase text-muted-foreground">
            <StatusDot status={n.status} />
            {n.status}
          </span>
        </div>
        {children(n.id).length > 0 && (
          <ul>{children(n.id).map((c) => render(c, depth + 1, next))}</ul>
        )}
      </li>
    );
  };
  return <ul className="space-y-0.5">{roots.map((r) => render(r, 0, new Set()))}</ul>;
}

/* ---------- activity ---------- */

/** A real incident's recorded events, newest first. */
export function ActivityFeed({ events }: { events: ActivityEvent[] }) {
  if (events.length === 0) return <EmptyState title="No activity yet" />;
  const sorted = [...events].sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
  return (
    <ol className="relative space-y-3 border-l border-border pl-4">
      {sorted.map((e) => (
        <li key={e.id} className="relative">
          <span
            className="absolute -left-[21px] top-1.5 size-2 rounded-full border border-border bg-primary"
            aria-hidden="true"
          />
          <div className="text-sm">{e.label}</div>
          {e.detail && <div className="text-xs text-muted-foreground">{e.detail}</div>}
          <div className="font-mono text-[11px] text-muted-foreground">
            {e.at.slice(11, 19)} UTC · {e.type}
          </div>
        </li>
      ))}
    </ol>
  );
}
