/**
 * Data hooks for the IncidentGPT views.
 *
 * Presentational components receive plain props; these hooks are the only place the
 * data is fetched, so a visual redesign (e.g. in Lovable) never has to touch the
 * data layer. Polling is deliberate and modest: the backend has no push channel yet.
 */
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { getIncidentFn, listIncidentEventsFn, listIncidentsFn } from "./incidents.functions";

const POLL_MS = 10_000;

export type IncidentStateFilter = "all" | "active" | "past";

export function useIncidents(state: IncidentStateFilter) {
  const fetchList = useServerFn(listIncidentsFn);
  return useQuery({
    queryKey: ["incidentgpt", "incidents", state],
    queryFn: () => fetchList({ data: { state } }),
    refetchInterval: POLL_MS,
    retry: false,
  });
}

export function useIncident(incidentId: string) {
  const fetchOne = useServerFn(getIncidentFn);
  return useQuery({
    queryKey: ["incidentgpt", "incident", incidentId],
    queryFn: () => fetchOne({ data: { incidentId } }),
    refetchInterval: POLL_MS,
    retry: false,
  });
}

export function useIncidentEvents(incidentId: string) {
  const fetchEvents = useServerFn(listIncidentEventsFn);
  return useQuery({
    queryKey: ["incidentgpt", "incident-events", incidentId],
    queryFn: () => fetchEvents({ data: { incidentId, after: 0 } }),
    refetchInterval: POLL_MS,
    retry: false,
  });
}
