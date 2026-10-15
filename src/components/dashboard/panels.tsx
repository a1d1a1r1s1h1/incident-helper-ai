import { Link } from "@tanstack/react-router";
import type { ReactNode } from "react";
import { ChevronRight, Network, Server, Boxes } from "lucide-react";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";
import type {
  ActivityEvent,
  DashboardIncident,
  HealthStatus,
  KubeHealth,
  Severity,
  TelemetrySnapshot,
} from "@/lib/dashboard/contracts";

/* ---------- primitives ---------- */

export function Panel({
  title,
  action,
  children,
  className,
}: {
  title: string;
  action?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section className={cn("rounded-lg border border-border bg-card", className)}>
      <header className="flex items-center justify-between border-b border-border px-4 py-2.5">
        <h2 className="font-mono text-[11px] uppercase tracking-widest text-muted-foreground">{title}</h2>
        {action}
      </header>
      <div className="p-4">{children}</div>
    </section>
  );
}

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
      {pulse && <span className={cn("absolute inset-0 animate-ping rounded-full opacity-60", s.dot)} />}
      <span className={cn("relative inline-flex size-2.5 rounded-full", s.dot)} />
    </span>
  );
}

const SEV_STYLE: Record<Severity, string> = {
  critical: "border-destructive/60 bg-destructive/15 text-destructive",
  high: "border-warning/60 bg-warning/15 text-warning",
  medium: "border-primary/50 bg-primary/10 text-primary",
  low: "border-border bg-muted text-muted-foreground",
};

export function SeverityBadge({ severity }: { severity: Severity | null }) {
  if (!severity)
    return (
      <span className="rounded border border-border px-1.5 py-0.5 font-mono text-[10px] uppercase text-muted-foreground" title="Severity not provided by backend">
        n/a
      </span>
    );
  return (
    <span className={cn("rounded border px-1.5 py-0.5 font-mono text-[10px] uppercase", SEV_STYLE[severity])}>
      {severity}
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
  connected: boolean;
  activeIncidents: number | null;
  criticalIncidents: number | null;
  services: { healthy: number; unhealthy: number } | null;
  clusters: { available: number; total: number } | null;
  lastRefresh: string | null;
};

function Stat({ label, value, sub, tone }: { label: string; value: ReactNode; sub?: ReactNode; tone?: string }) {
  return (
    <div className="min-w-0 px-4 py-3">
      <div className="font-mono text-[10px] uppercase tracking-widest text-muted-foreground">{label}</div>
      <div className={cn("mt-1 truncate text-2xl font-semibold tabular-nums", tone)}>{value}</div>
      {sub && <div className="mt-0.5 truncate text-xs text-muted-foreground">{sub}</div>}
    </div>
  );
}

export function SystemHealthBar({ o }: { o: SystemOverview }) {
  const s = STATUS_STYLE[o.status];
  const dash = "—";
  return (
    <section className="overflow-hidden rounded-lg border border-border bg-card">
      <div className="grid grid-cols-2 divide-border sm:grid-cols-3 lg:grid-cols-6 lg:divide-x [&>*]:border-b [&>*]:border-border lg:[&>*]:border-b-0">
        <div className="col-span-2 flex items-center gap-3 px-4 py-3 sm:col-span-3 lg:col-span-1">
          <StatusDot status={o.status} pulse={o.status !== "healthy" && o.status !== "unknown"} />
          <div>
            <div className="font-mono text-[10px] uppercase tracking-widest text-muted-foreground">System</div>
            <div className={cn("text-xl font-semibold", s.text)}>{s.label}</div>
          </div>
        </div>
        <Stat label="Active incidents" value={o.activeIncidents ?? dash} tone={o.activeIncidents ? "text-warning" : undefined} />
        <Stat
          label="Critical"
          value={o.criticalIncidents ?? dash}
          tone={o.criticalIncidents ? "text-destructive" : undefined}
          sub={o.criticalIncidents === null ? "severity not provided" : undefined}
        />
        <Stat
          label="Services"
          value={o.services ? `${o.services.healthy}/${o.services.healthy + o.services.unhealthy}` : dash}
          sub={o.services ? `${o.services.unhealthy} unhealthy` : "no telemetry"}
        />
        <Stat
          label="Clusters up"
          value={o.clusters ? `${o.clusters.available}/${o.clusters.total}` : dash}
          sub={o.clusters ? undefined : "no telemetry"}
        />
        <div className="px-4 py-3">
          <div className="font-mono text-[10px] uppercase tracking-widest text-muted-foreground">Backend</div>
          <div className="mt-1.5 flex items-center gap-2 text-sm">
            <StatusDot status={o.connected ? "healthy" : "critical"} />
            {o.connected ? "Connected" : "Disconnected"}
          </div>
          <div className="mt-1 font-mono text-[11px] text-muted-foreground">
            {o.lastRefresh ? `refreshed ${new Date(o.lastRefresh).toISOString().slice(11, 19)} UTC` : "never refreshed"}
          </div>
        </div>
      </div>
    </section>
  );
}

/* ---------- incidents ---------- */

export function IncidentsPanel({ items, isDemo }: { items: DashboardIncident[]; isDemo: boolean }) {
  const now = Date.now();
  if (items.length === 0) return <EmptyState title="No active incidents" hint="Nothing currently needs attention." />;
  const order: Record<string, number> = { critical: 0, high: 1, medium: 2, low: 3 };
  const sorted = [...items].sort(
    (a, b) =>
      (a.state === "active" ? 0 : 1) - (b.state === "active" ? 0 : 1) ||
      (order[a.severity ?? ""] ?? 9) - (order[b.severity ?? ""] ?? 9) ||
      Date.parse(b.detectedAt) - Date.parse(a.detectedAt),
  );
  return (
    <ul className="-m-4 divide-y divide-border">
      {sorted.map((i) => {
        const inner = (
          <>
            <span
              className={cn("w-0.5 self-stretch rounded-full", i.severity === "critical" ? "bg-destructive" : "bg-transparent")}
              aria-hidden="true"
            />
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <SeverityBadge severity={i.severity} />
                <span className="truncate text-sm font-medium">{i.title}</span>
                {i.state === "past" && <span className="font-mono text-[10px] uppercase text-muted-foreground">past</span>}
              </div>
              <div className="mt-1 flex flex-wrap gap-x-3 gap-y-0.5 font-mono text-[11px] text-muted-foreground">
                <span>{i.workload ?? "—"}</span>
                <span>ns:{i.namespace ?? "—"}</span>
                <span>cl:{i.cluster ?? "—"}</span>
                <span>stage:{i.stage}</span>
                <span className={i.rootCause ? "text-foreground" : undefined}>cause:{i.rootCause ?? "pending"}</span>
              </div>
            </div>
            <div className="shrink-0 text-right font-mono text-[11px] text-muted-foreground">
              <div>{timeSince(i.detectedAt, now)} ago</div>
              <div className="hidden sm:block">{i.detectedAt.slice(11, 16)} UTC</div>
            </div>
            <ChevronRight className="size-4 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5" />
          </>
        );
        const cls = "group flex items-center gap-3 px-4 py-3 transition-colors hover:bg-accent/40";
        return (
          <li key={i.id}>
            {isDemo ? (
              <div className={cn(cls, "cursor-default")} title="Demo incident — no detail page">{inner}</div>
            ) : (
              <Link to="/incidents/$incidentId" params={{ incidentId: i.id }} className={cls} aria-label={`Investigate ${i.title}`}>
                {inner}
              </Link>
            )}
          </li>
        );
      })}
    </ul>
  );
}

/* ---------- kubernetes health ---------- */

function Bar({ parts }: { parts: { v: number; cls: string; label: string }[] }) {
  const total = parts.reduce((s, p) => s + p.v, 0) || 1;
  return (
    <div className="flex h-1.5 overflow-hidden rounded-full bg-muted">
      {parts.map((p) => (
        <div key={p.label} className={p.cls} style={{ width: `${(p.v / total) * 100}%` }} title={`${p.label}: ${p.v}`} />
      ))}
    </div>
  );
}

export function KubeHealthPanel({ k }: { k: KubeHealth }) {
  const rows = [
    { name: "Pods", parts: [
      { v: k.pods.running, cls: "bg-success", label: "running" },
      { v: k.pods.pending, cls: "bg-primary", label: "pending" },
      { v: k.pods.restarting, cls: "bg-warning", label: "restarting" },
      { v: k.pods.failed, cls: "bg-destructive", label: "failed" },
    ] },
    { name: "Nodes", parts: [
      { v: k.nodes.ready, cls: "bg-success", label: "ready" },
      { v: k.nodes.notReady, cls: "bg-destructive", label: "not ready" },
    ] },
    { name: "Deployments", parts: [
      { v: k.deployments.available, cls: "bg-success", label: "available" },
      { v: k.deployments.degraded, cls: "bg-warning", label: "degraded" },
    ] },
    { name: "Services", parts: [
      { v: k.services.healthy, cls: "bg-success", label: "healthy" },
      { v: k.services.unhealthy, cls: "bg-destructive", label: "unhealthy" },
    ] },
  ];
  return (
    <div className="space-y-4">
      {rows.map((r) => (
        <div key={r.name}>
          <div className="mb-1.5 flex items-baseline justify-between gap-2">
            <span className="text-sm">{r.name}</span>
            <span className="flex flex-wrap justify-end gap-x-2 font-mono text-[11px] text-muted-foreground">
              {r.parts.map((p) => (
                <span key={p.label}>{p.v} {p.label}</span>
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

export function TopologyPanel({ topology }: { topology: TelemetrySnapshot["topology"] }) {
  const byId = new Map(topology.nodes.map((n) => [n.id, n]));
  const children = (id: string) =>
    topology.edges.filter((e) => e.from === id).map((e) => byId.get(e.to)).filter((n): n is NonNullable<typeof n> => !!n);
  const targets = new Set(topology.edges.map((e) => e.to));
  const roots = topology.nodes.filter((n) => !targets.has(n.id));
  if (topology.nodes.length === 0) return <EmptyState title="No topology reported" />;

  const render = (n: (typeof topology.nodes)[number], depth: number, seen: Set<string>): ReactNode => {
    if (seen.has(n.id)) return null;
    const next = new Set(seen).add(n.id);
    const Icon = KIND_ICON[n.kind];
    return (
      <li key={`${n.id}-${depth}`}>
        <div className="flex items-center gap-2 rounded px-2 py-1 hover:bg-accent/40" style={{ paddingLeft: depth * 16 + 8 }}>
          <Icon className="size-3.5 text-muted-foreground" />
          <span className="font-mono text-xs">{n.name}</span>
          <span className="font-mono text-[10px] uppercase text-muted-foreground">{n.kind}</span>
          <span className="ml-auto"><StatusDot status={n.status} /></span>
        </div>
        {children(n.id).length > 0 && <ul>{children(n.id).map((c) => render(c, depth + 1, next))}</ul>}
      </li>
    );
  };
  return <ul className="space-y-0.5">{roots.map((r) => render(r, 0, new Set()))}</ul>;
}

/* ---------- activity ---------- */

const STAGE_LABEL: Record<string, string> = {
  detected: "Incident detected",
  context_built: "Context collected",
  correlated: "Correlation completed",
  hypothesis: "Root-cause hypothesis generated",
  remediation_proposed: "Remediation proposed",
  approval_requested: "Approval requested",
  remediation_executed: "Remediation executed",
  verified: "Verification completed",
};

export function stageLabel(type: string) {
  return STAGE_LABEL[type] ?? type.replaceAll("_", " ");
}

export function ActivityFeed({ events }: { events: ActivityEvent[] }) {
  if (events.length === 0) return <EmptyState title="No activity yet" />;
  const sorted = [...events].sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
  return (
    <ol className="relative space-y-3 border-l border-border pl-4">
      {sorted.map((e) => (
        <li key={e.id} className="relative">
          <span className="absolute -left-[21px] top-1.5 size-2 rounded-full border border-border bg-primary" aria-hidden="true" />
          <div className="text-sm">{e.label}</div>
          <div className="font-mono text-[11px] text-muted-foreground">{e.at.slice(11, 19)} UTC · {e.type}</div>
        </li>
      ))}
    </ol>
  );
}
