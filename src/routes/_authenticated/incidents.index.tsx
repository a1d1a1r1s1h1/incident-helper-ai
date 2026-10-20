import { createFileRoute, Link } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { Search } from "lucide-react";
import { INCIDENT_LIST_LIMIT, useIncidentsView } from "@/lib/incidentgpt/source";
import {
  DataState,
  DemoBadge,
  LiveBadge,
  PageHeader,
  SeverityBadge,
  StatusBadge,
  relTime,
} from "@/components/monitoring/primitives";
import { ViewGate, pageHead } from "@/components/monitoring/view-gate";
import { Input } from "@/components/ui/input";
import type { IncidentState, IncidentSummary, Severity } from "@/lib/incidentgpt/contracts";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/_authenticated/incidents/")({
  head: () =>
    pageHead(
      "Incidents",
      "Search and filter Kubernetes incidents detected and diagnosed by IncidentGPT.",
    ),
  component: IncidentsPage,
});

const SEVS: Severity[] = ["sev1", "sev2", "sev3", "sev4"];
const STATES: IncidentState[] = ["active", "past"];

function IncidentsPage() {
  const view = useIncidentsView();
  return (
    <div className="h-full overflow-y-auto">
      <div className="mx-auto max-w-7xl space-y-5 p-4 md:p-6">
        <PageHeader
          title="Incidents"
          subtitle="Detected and correlated by the IncidentGPT backend"
          actions={
            view.status === "fixture" ? (
              <DemoBadge />
            ) : view.status === "live" ? (
              <LiveBadge fetchedAt={view.fetchedAt} />
            ) : null
          }
        />
        <ViewGate view={view}>{(d) => <IncidentTable rows={d} />}</ViewGate>
      </div>
    </div>
  );
}

function Chip({
  on,
  onClick,
  children,
}: {
  on: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      aria-pressed={on}
      onClick={onClick}
      className={cn(
        "rounded-md border px-2 py-1 font-mono text-[11px] uppercase transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
        on
          ? "border-primary bg-primary/10 text-foreground"
          : "text-muted-foreground hover:text-foreground",
      )}
    >
      {children}
    </button>
  );
}

function IncidentTable({ rows }: { rows: IncidentSummary[] }) {
  const [q, setQ] = useState("");
  const [sev, setSev] = useState<Severity[]>([]);
  const [st, setSt] = useState<IncidentState[]>([]);
  const toggle = <T,>(arr: T[], v: T) =>
    arr.includes(v) ? arr.filter((x) => x !== v) : [...arr, v];
  // The backend has no severity: only offer the filter and column when the data has one (demo data does).
  const hasSeverity = rows.some((r) => r.severity !== null);
  const filtered = useMemo(
    () =>
      rows.filter(
        (r) =>
          (!q ||
            `${r.id} ${r.title} ${r.service ?? ""} ${r.namespace ?? ""} ${r.cluster ?? ""}`
              .toLowerCase()
              .includes(q.toLowerCase())) &&
          (!sev.length || (r.severity !== null && sev.includes(r.severity))) &&
          (!st.length || st.includes(r.state)),
      ),
    [rows, q, sev, st],
  );
  const count = (s: IncidentState) => rows.filter((r) => r.state === s).length;

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative w-full sm:w-72">
          <Search className="absolute left-2.5 top-2.5 size-4 text-muted-foreground" />
          <Input
            className="pl-8"
            placeholder="Search id, title, service…"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            aria-label="Search incidents"
          />
        </div>
        {hasSeverity && (
          <div className="flex flex-wrap gap-1">
            {SEVS.map((s) => (
              <Chip key={s} on={sev.includes(s)} onClick={() => setSev(toggle(sev, s))}>
                {s}
              </Chip>
            ))}
          </div>
        )}
        <div className="flex flex-wrap gap-1">
          {STATES.map((s) => (
            <Chip key={s} on={st.includes(s)} onClick={() => setSt(toggle(st, s))}>
              {s} ({count(s)})
            </Chip>
          ))}
        </div>
      </div>
      {filtered.length === 0 ? (
        <DataState
          kind="empty"
          body={
            rows.length === 0
              ? "The backend has not detected any incidents."
              : "No incidents match these filters."
          }
        />
      ) : (
        <div className="hud-panel overflow-x-auto rounded-lg border bg-card">
          <table className="w-full min-w-[760px] text-sm">
            <thead className="border-b font-mono text-[10px] uppercase tracking-wider text-muted-foreground">
              <tr className="text-left">
                {hasSeverity && <th className="px-4 py-2.5 font-normal">Sev</th>}
                <th className={cn("font-normal", !hasSeverity && "px-4 py-2.5")}>Incident</th>
                <th className="font-normal">Status</th>
                <th className="font-normal">Diagnosis (top hypothesis)</th>
                <th className="px-4 text-right font-normal">Started</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {filtered.map((r) => (
                <tr key={r.id} className="hover:bg-muted/30">
                  {hasSeverity && (
                    <td className="px-4 py-3">
                      <SeverityBadge severity={r.severity} />
                    </td>
                  )}
                  <td className={cn(!hasSeverity && "px-4")}>
                    <Link
                      to="/incidents/$id"
                      params={{ id: r.id }}
                      className="font-medium hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      {r.title}
                    </Link>
                    <div className="font-mono text-[11px] text-muted-foreground">
                      {[r.id, [r.cluster, r.namespace].filter(Boolean).join("/"), r.service]
                        .filter(Boolean)
                        .join(" · ")}
                    </div>
                  </td>
                  <td>
                    <StatusBadge state={r.state} agedOut={r.agedOut} />
                    <div className="font-mono text-[10px] uppercase text-muted-foreground">
                      {r.stage}
                    </div>
                  </td>
                  <td className="max-w-xs text-xs text-muted-foreground">
                    {r.abstained ? "No diagnosis (abstained)" : (r.rootCauseSummary ?? "—")}
                    {r.topScore != null && (
                      <span
                        className="ml-1 font-mono text-foreground"
                        title="Weighted-sum score (0-1), not a probability"
                      >
                        score {r.topScore.toFixed(2)}
                      </span>
                    )}
                  </td>
                  <td className="px-4 text-right font-mono text-xs text-muted-foreground">
                    {relTime(r.startedAt)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {rows.length >= INCIDENT_LIST_LIMIT && (
        <p className="text-xs text-muted-foreground">
          Showing the {INCIDENT_LIST_LIMIT} most recent incidents.
        </p>
      )}
    </div>
  );
}
