import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { AccessDenied, LoadError, SourceBanner } from "@/components/incidents/data-state";
import { IncidentTable } from "@/components/incidents/incident-table";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { useIncidents, type IncidentStateFilter } from "@/lib/incidentgpt/hooks";

export const Route = createFileRoute("/_authenticated/incidents/")({
  head: () => ({
    meta: [
      { title: "Incidents — incidentGPT" },
      {
        name: "description",
        content: "Kubernetes incidents detected and diagnosed by IncidentGPT.",
      },
    ],
  }),
  component: IncidentsPage,
});

const FILTERS: { value: IncidentStateFilter; label: string }[] = [
  { value: "all", label: "All" },
  { value: "active", label: "Active" },
  { value: "past", label: "Past" },
];

function IncidentsPage() {
  const navigate = useNavigate();
  const [state, setState] = useState<IncidentStateFilter>("all");
  const query = useIncidents(state);
  const result = query.data;

  return (
    <div className="h-full overflow-y-auto">
      <div className="mx-auto max-w-6xl px-6 py-10">
        <h1 className="text-3xl font-bold">Incidents</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          Detected by IncidentGPT from live cluster signals and diagnosed by deterministic rules.
        </p>

        <div className="mt-4 min-h-6">
          {result?.ok && <SourceBanner source={result.source} fetchedAt={result.fetchedAt} />}
        </div>

        <div className="mt-4 flex items-center gap-2" role="group" aria-label="Filter by state">
          {FILTERS.map((filter) => (
            <Button
              key={filter.value}
              size="sm"
              variant={state === filter.value ? "default" : "outline"}
              aria-pressed={state === filter.value}
              onClick={() => setState(filter.value)}
            >
              {filter.label}
              {result?.ok && filter.value !== "all" ? ` (${result.data.counts[filter.value]})` : ""}
            </Button>
          ))}
        </div>

        <div className="mt-6">
          {query.isPending && <Skeleton className="h-48 w-full" />}
          {query.error && <AccessDenied message={query.error.message} />}
          {result && !result.ok && <LoadError error={result.error} />}
          {result?.ok && (
            <IncidentTable
              items={result.data.items}
              onOpen={(incidentId) =>
                navigate({ to: "/incidents/$incidentId", params: { incidentId } })
              }
            />
          )}
        </div>
      </div>
    </div>
  );
}
