import type { ReactNode } from "react";
import { AlertTriangle, Ban, FlaskConical, PlugZap, SearchX, ShieldAlert } from "lucide-react";
import { cn } from "@/lib/utils";
import type { Health, IncidentState, Severity } from "@/lib/incidentgpt/contracts";
import type { ViewState } from "@/lib/incidentgpt/data-mode";

export function Panel({ title, action, children, className, demo }: { title?: string; action?: ReactNode; children: ReactNode; className?: string; demo?: boolean }) {
  return (
    <section className={cn("hud-panel rounded-lg border bg-card", className)}>
      {title && (
        <header className="flex items-center justify-between gap-2 border-b border-border px-4 py-2.5">
          <h2 className="flex items-center gap-2 font-mono text-[11px] uppercase tracking-widest text-muted-foreground">{title}{demo && <DemoBadge />}</h2>
          {action}
        </header>
      )}
      <div className="p-4">{children}</div>
    </section>
  );
}

/** The brand mark: a targeting reticle (the same one the IncidentGPT console shows). */
export function BrandMark({ className }: { className?: string }) {
  return <span className={cn("reticle", className)} aria-hidden />;
}

export function DemoBadge({ className }: { className?: string }) {
  return (
    <span className={cn("inline-flex items-center gap-1 rounded bg-demo/20 px-1.5 py-0.5 font-mono text-[10px] uppercase tracking-wider text-demo-foreground ring-1 ring-demo/50", className)}>
      <FlaskConical className="size-3" />Demo data
    </span>
  );
}

const sevCls: Record<Severity, string> = {
  sev1: "bg-sev1/15 text-sev1 ring-sev1/40",
  sev2: "bg-sev2/15 text-sev2 ring-sev2/40",
  sev3: "bg-sev3/15 text-sev3 ring-sev3/40",
  sev4: "bg-sev4/15 text-sev4 ring-sev4/40",
};
export function SeverityBadge({ severity }: { severity: Severity | null }) {
  // The backend has no severity: say so rather than showing a plausible-looking one.
  if (!severity) {
    return <span title="The backend does not provide a severity" className="inline-flex rounded px-1.5 py-0.5 font-mono text-[11px] uppercase text-muted-foreground ring-1 ring-border">n/a</span>;
  }
  return <span className={cn("inline-flex rounded px-1.5 py-0.5 font-mono text-[11px] font-semibold uppercase ring-1", sevCls[severity])}>{severity}</span>;
}

/**
 * The backend's only states are active and past. "Past" is never shown as resolved
 * or fixed (no green): nothing in the pipeline verifies a fix, and `agedOut` says so.
 */
export function StatusBadge({ state, agedOut }: { state: IncidentState; agedOut?: boolean }) {
  if (state === "active") {
    return <span className="inline-flex items-center gap-1.5 text-xs text-warning"><span className="size-1.5 animate-pulse rounded-full bg-current" />Active</span>;
  }
  return (
    <span className="inline-flex items-center gap-1.5 text-xs text-muted-foreground" title={agedOut ? "No longer recent. Nothing in the pipeline verified that it was fixed." : undefined}>
      <span className="size-1.5 rounded-full bg-current" />Past{agedOut ? " · aged out" : ""}
    </span>
  );
}

const healthCls: Record<Health, string> = { healthy: "bg-success", degraded: "bg-warning", down: "bg-destructive", unknown: "bg-muted-foreground" };
export function HealthDot({ health, label }: { health: Health; label?: boolean }) {
  return (
    <span className="inline-flex items-center gap-1.5 text-xs capitalize">
      <span className={cn("size-2 rounded-full", healthCls[health])} aria-hidden />
      {label ? health : <span className="sr-only">{health}</span>}
    </span>
  );
}

export function StatCard({ label, value, hint, tone, children }: { label: string; value: ReactNode; hint?: ReactNode; tone?: "danger" | "warn" | "ok"; children?: ReactNode }) {
  return (
    <div className="hud-panel rounded-lg border bg-card p-4">
      <div className="font-mono text-[10px] uppercase tracking-widest text-muted-foreground">{label}</div>
      <div className={cn("mt-2 text-2xl font-semibold tabular-nums", tone === "danger" && "text-destructive", tone === "warn" && "text-warning", tone === "ok" && "text-success")}>{value}</div>
      {hint && <div className="mt-1 text-xs text-muted-foreground">{hint}</div>}
      {children}
    </div>
  );
}

export function DataState({ kind, title, body }: { kind: "disconnected" | "empty" | "error" | "not_found" | "loading" | "forbidden" | "unavailable"; title?: string; body?: ReactNode }) {
  if (kind === "loading") {
    return <div className="grid gap-4 md:grid-cols-3">{[0, 1, 2].map((i) => <div key={i} className="h-28 animate-pulse rounded-lg bg-muted" />)}</div>;
  }
  const Icon = kind === "disconnected" ? PlugZap : kind === "error" ? AlertTriangle : kind === "forbidden" ? ShieldAlert : kind === "unavailable" ? Ban : SearchX;
  const defaults = {
    disconnected: ["Backend not connected", "Live data from the IncidentGPT backend isn't available. No simulated data is shown in live mode."],
    forbidden: ["Not an authorized operator", "You are signed in, but this account is not on the IncidentGPT operator allowlist."],
    unavailable: ["Not available from the backend", "The IncidentGPT backend has no API for this yet. Nothing is estimated or simulated here."],
    empty: ["Nothing here yet", "No records match."],
    error: ["Couldn't load data", "The backend returned an error. Demo data is never substituted."],
    not_found: ["Not found", "This record doesn't exist."],
  } as const;
  return (
    <div className="flex flex-col items-center justify-center gap-3 rounded-lg border border-dashed p-10 text-center">
      <Icon className={cn("size-6", kind === "error" ? "text-destructive" : "text-muted-foreground")} />
      <div className="font-medium">{title ?? defaults[kind][0]}</div>
      <p className="max-w-md text-sm text-muted-foreground">{body ?? defaults[kind][1]}</p>
    </div>
  );
}

/** Something the backend does not provide: said plainly, in place of a number or chart that would be invented. */
export function Unavailable({ what, note }: { what: string; note?: string }) {
  return (
    <div className="flex min-h-32 flex-col items-center justify-center gap-1 rounded-md border border-dashed border-border px-4 py-6 text-center">
      <p className="text-sm"><span className="font-medium text-foreground">{what}</span> <span className="text-muted-foreground">unavailable</span></p>
      <p className="max-w-sm text-xs text-muted-foreground">{note ?? "The IncidentGPT backend does not provide this data yet."}</p>
    </div>
  );
}

export function LiveBadge({ fetchedAt }: { fetchedAt: string }) {
  return (
    <span className="inline-flex items-center gap-1.5 font-mono text-[11px] text-muted-foreground" role="status">
      <span className="size-1.5 rounded-full bg-success" aria-hidden />Live · updated {new Date(fetchedAt).toISOString().slice(11, 19)}Z
    </span>
  );
}

/** The top-bar connection state. Not for fixture mode, where the demo badge shows instead. */
export function BackendPill({ view }: { view: ViewState<unknown> }) {
  const [dot, label, hint]: [string, string, string] =
    view.status === "live" ? ["bg-success", "Backend: connected", "IncidentGPT backend is reachable"]
    : view.status === "loading" ? ["bg-muted-foreground animate-pulse", "Backend: checking…", "Checking the IncidentGPT backend"]
    : view.status === "forbidden" ? ["bg-warning", "Backend: not an operator", "This account is not on the operator allowlist"]
    : view.status === "disconnected" ? ["bg-destructive", "Backend: not connected", view.message]
    : view.status === "error" ? ["bg-destructive", "Backend: error", view.message]
    : ["bg-muted-foreground", "Backend: unknown", ""];
  return (
    <span className="inline-flex items-center gap-1.5 text-xs text-muted-foreground" title={hint}>
      <span className={cn("size-1.5 rounded-full", dot)} />{label}
    </span>
  );
}

export function PageHeader({ title, subtitle, actions }: { title: string; subtitle?: ReactNode; actions?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-3">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
        {subtitle && <p className="mt-1 text-sm text-muted-foreground">{subtitle}</p>}
      </div>
      {actions}
    </div>
  );
}

export function Meter({ value, className }: { value: number; className?: string }) {
  const tone = value >= 85 ? "bg-destructive" : value >= 70 ? "bg-warning" : "bg-success";
  return (
    <div className={cn("h-1.5 w-full overflow-hidden rounded-full bg-muted", className)} role="meter" aria-valuenow={value} aria-valuemin={0} aria-valuemax={100}>
      <div className={cn("h-full rounded-full", tone)} style={{ width: `${Math.min(100, value)}%` }} />
    </div>
  );
}

export function relTime(isoStr: string) {
  if (Number.isNaN(Date.parse(isoStr))) return "—";
  const m = Math.round((Date.now() - Date.parse(isoStr)) / 60000);
  if (m < 60) return `${m}m ago`;
  if (m < 1440) return `${Math.round(m / 60)}h ago`;
  return `${Math.round(m / 1440)}d ago`;
}
export const clock = (isoStr: string) => new Date(isoStr).toISOString().slice(11, 16) + "Z";
