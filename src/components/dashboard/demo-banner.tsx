import { Link } from "@tanstack/react-router";

/** Persistent indicator shown on every screen that renders demo data. */
export function DemoBanner({ exitTo }: { exitTo: "/dashboard" | "/infrastructure" }) {
  return (
    <div role="status" className="sticky top-0 z-20 flex items-center justify-between gap-3 border-b border-warning/50 bg-warning/15 px-4 py-2 text-sm text-warning backdrop-blur">
      <span>
        <strong className="font-mono tracking-widest">DEMO DATA</strong> — illustrative sample for design preview. Not your cluster.
      </span>
      <Link to={exitTo} search={{}} className="shrink-0 underline underline-offset-4">Exit demo</Link>
    </div>
  );
}

export function TelemetryUnavailable({ demoTo }: { demoTo: "/dashboard" | "/infrastructure" }) {
  return (
    <div className="flex min-h-32 flex-col items-center justify-center gap-1 rounded-md border border-dashed border-border px-4 py-6 text-center">
      <p className="text-sm font-medium">Telemetry not connected</p>
      <p className="max-w-sm text-xs text-muted-foreground">
        The IncidentGPT backend does not provide this data yet.{" "}
        <Link to={demoTo} search={{ demo: true }} className="underline underline-offset-4">Preview with demo data</Link>
      </p>
    </div>
  );
}
