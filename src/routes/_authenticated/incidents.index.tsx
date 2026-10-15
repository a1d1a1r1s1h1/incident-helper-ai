import { createFileRoute, Link } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { Search } from "lucide-react";
import { fixtures } from "@/lib/incidentgpt/fixtures";
import { useViewData } from "@/lib/incidentgpt/data-mode";
import { DataState, DemoBadge, PageHeader, SeverityBadge, StatusBadge, relTime } from "@/components/monitoring/primitives";
import { ViewGate, pageHead } from "@/components/monitoring/view-gate";
import { Input } from "@/components/ui/input";
import type { IncidentStatus, IncidentSummary, Severity } from "@/lib/incidentgpt/contracts";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/_authenticated/incidents/")({
  head: () => pageHead("Incidents", "Search and filter Kubernetes incidents by severity, status and service."),
  component: IncidentsPage,
});

const SEVS: Severity[] = ["sev1", "sev2", "sev3", "sev4"];
const STATUSES: IncidentStatus[] = ["open", "investigating", "mitigated", "resolved"];

function IncidentsPage() {
  const view = useViewData(fixtures.incidents);
  return (
    <div className="h-full overflow-y-auto">
      <div className="mx-auto max-w-7xl space-y-5 p-4 md:p-6">
        <PageHeader title="Incidents" subtitle="Detected and correlated by the IncidentGPT backend" actions={view.status === "fixture" ? <DemoBadge /> : null} />
        <ViewGate view={view}>{(d) => <IncidentTable rows={d} />}</ViewGate>
      </div>
    </div>
  );
}

function Chip({ on, onClick, children }: { on: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button type="button" aria-pressed={on} onClick={onClick}
      className={cn("rounded-md border px-2 py-1 font-mono text-[11px] uppercase transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring", on ? "border-primary bg-primary/10 text-foreground" : "text-muted-foreground hover:text-foreground")}>
      {children}
    </button>
  );
}

function IncidentTable({ rows }: { rows: IncidentSummary[] }) {
  const [q, setQ] = useState("");
  const [sev, setSev] = useState<Severity[]>([]);
  const [st, setSt] = useState<IncidentStatus[]>([]);
  const toggle = <T,>(arr: T[], v: T) => (arr.includes(v) ? arr.filter((x) => x !== v) : [...arr, v]);
  const filtered = useMemo(() => rows.filter((r) =>
    (!q || `${r.id} ${r.title} ${r.service} ${r.namespace} ${r.cluster}`.toLowerCase().includes(q.toLowerCase())) &&
    (!sev.length || sev.includes(r.severity)) && (!st.length || st.includes(r.status))), [rows, q, sev, st]);

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative w-full sm:w-72">
          <Search className="absolute left-2.5 top-2.5 size-4 text-muted-foreground" />
          <Input className="pl-8" placeholder="Search id, title, service…" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search incidents" />
        </div>
        <div className="flex flex-wrap gap-1">{SEVS.map((s) => <Chip key={s} on={sev.includes(s)} onClick={() => setSev(toggle(sev, s))}>{s}</Chip>)}</div>
        <div className="flex flex-wrap gap-1">{STATUSES.map((s) => <Chip key={s} on={st.includes(s)} onClick={() => setSt(toggle(st, s))}>{s}</Chip>)}</div>
      </div>
      {filtered.length === 0 ? <DataState kind="empty" body="No incidents match these filters." /> : (
        <div className="overflow-x-auto rounded-lg border bg-card">
          <table className="w-full min-w-[760px] text-sm">
            <thead className="border-b font-mono text-[10px] uppercase tracking-wider text-muted-foreground">
              <tr className="text-left"><th className="px-4 py-2.5 font-normal">Sev</th><th className="font-normal">Incident</th><th className="font-normal">Status</th><th className="font-normal">Root cause (top hypothesis)</th><th className="px-4 text-right font-normal">Started</th></tr>
            </thead>
            <tbody className="divide-y">
              {filtered.map((r) => (
                <tr key={r.id} className="hover:bg-muted/30">
                  <td className="px-4 py-3"><SeverityBadge severity={r.severity} /></td>
                  <td>
                    <Link to="/incidents/$id" params={{ id: r.id }} className="font-medium hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">{r.title}</Link>
                    <div className="font-mono text-[11px] text-muted-foreground">{r.id} · {r.cluster}/{r.namespace} · {r.service}</div>
                  </td>
                  <td><StatusBadge status={r.status} /></td>
                  <td className="max-w-xs text-xs text-muted-foreground">
                    {r.rootCauseSummary ?? "—"}
                    {r.topHypothesisConfidence != null && <span className="ml-1 font-mono text-foreground">({Math.round(r.topHypothesisConfidence * 100)}%)</span>}
                  </td>
                  <td className="px-4 text-right font-mono text-xs text-muted-foreground">{relTime(r.startedAt)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
