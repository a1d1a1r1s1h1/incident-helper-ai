import { createFileRoute, Link } from "@tanstack/react-router";
import { ArrowLeft } from "lucide-react";
import { AccessDenied, LoadError, SourceBanner } from "@/components/incidents/data-state";
import { IncidentDetailView } from "@/components/incidents/incident-detail";
import { Skeleton } from "@/components/ui/skeleton";
import { useIncident, useIncidentEvents } from "@/lib/incidentgpt/hooks";

export const Route = createFileRoute("/_authenticated/incidents/$incidentId")({
  head: () => ({
    meta: [
      { title: "Incident — incidentGPT" },
      {
        name: "description",
        content: "One Kubernetes incident: diagnosis, evidence and timeline.",
      },
    ],
  }),
  component: IncidentPage,
});

function IncidentPage() {
  const { incidentId } = Route.useParams();
  const incident = useIncident(incidentId);
  const events = useIncidentEvents(incidentId);
  const result = incident.data;
  // The timeline is a supporting view: if only it fails, the incident still shows.
  const timeline = events.data?.ok ? events.data.data.items : undefined;

  return (
    <div className="h-full overflow-y-auto">
      <div className="mx-auto max-w-4xl px-6 py-10">
        <Link
          to="/incidents"
          className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"
        >
          <ArrowLeft className="size-4" />
          All incidents
        </Link>

        <div className="mt-4 min-h-6">
          {result?.ok && <SourceBanner source={result.source} fetchedAt={result.fetchedAt} />}
        </div>

        <div className="mt-6">
          {incident.isPending && <Skeleton className="h-64 w-full" />}
          {incident.error && <AccessDenied message={incident.error.message} />}
          {result && !result.ok && <LoadError error={result.error} />}
          {result?.ok && <IncidentDetailView incident={result.data} events={timeline} />}
        </div>
      </div>
    </div>
  );
}
