/**
 * The data source for each view: the live adapter (authenticated server functions
 * -> mapper) plus the explicit demo fixture, handed to `useViewData`, which decides
 * which one applies. A page calls exactly one hook from here and renders the state
 * it gets back.
 *
 * The browser never talks to the IncidentGPT backend. Every live request goes
 * through a TanStack server function (incidents.functions.ts) that enforces the
 * Supabase session and the operator allowlist on the server.
 */
import { useServerFn } from "@tanstack/react-start";
import type { IncidentDetail, IncidentSummary, OverviewSnapshot } from "./contracts";
import { useViewData, type ViewState } from "./data-mode";
import { fixtures } from "./fixtures";
import {
  getIncidentFn,
  getStatusFn,
  listIncidentEventsFn,
  listIncidentsFn,
} from "./incidents.functions";
import { toIncidentDetail, toIncidentSummaries, toOverview } from "./mappers";
import { UUID_PATTERN, type ApiResult, type ServiceStatus } from "./schemas";

/**
 * The most the API returns in one list (its own maximum). The backend's `counts` cover the
 * window it read, which grows with `limit` (limit x 4 raw rows, up to 500), so the overview
 * and the list both ask for the largest window: with a small limit the counts would be a
 * fraction of the real totals.
 */
export const INCIDENT_LIST_LIMIT = 200;

function mapResult<A, B>(result: ApiResult<A>, map: (data: A) => B): ApiResult<B> {
  return result.ok ? { ...result, data: map(result.data) } : result;
}

export function useIncidentsView(): ViewState<IncidentSummary[]> {
  const list = useServerFn(listIncidentsFn);
  return useViewData({
    key: ["incidents"],
    live: async () =>
      mapResult(
        await list({ data: { state: "all", limit: INCIDENT_LIST_LIMIT } }),
        toIncidentSummaries,
      ),
    fixture: fixtures.incidents,
  });
}

export function useIncidentView(id: string): ViewState<IncidentDetail> {
  const getOne = useServerFn(getIncidentFn);
  const getEvents = useServerFn(listIncidentEventsFn);
  return useViewData({
    key: ["incident", id],
    live: async (): Promise<ApiResult<IncidentDetail>> => {
      // Live incident ids are UUIDs: anything else cannot exist, so do not ask.
      if (!UUID_PATTERN.test(id)) {
        return { ok: false, error: { kind: "not_found", message: "Not a valid incident id" } };
      }
      const [detail, events] = await Promise.all([
        getOne({ data: { incidentId: id } }),
        getEvents({ data: { incidentId: id, after: 0 } }),
      ]);
      if (!detail.ok) return detail;
      // The timeline supports the incident: if only it fails, the incident still shows.
      return {
        ok: true,
        fetchedAt: detail.fetchedAt,
        data: toIncidentDetail(detail.data, events.ok ? events.data : null),
      };
    },
    fixture: () => fixtures.incident(id),
  });
}

export function useOverviewView(): ViewState<OverviewSnapshot> {
  const list = useServerFn(listIncidentsFn);
  const getStatus = useServerFn(getStatusFn);
  return useViewData({
    key: ["overview"],
    live: async (): Promise<ApiResult<OverviewSnapshot>> => {
      const [incidents, status] = await Promise.all([
        list({ data: { state: "all", limit: INCIDENT_LIST_LIMIT } }),
        getStatus(),
      ]);
      if (!incidents.ok) return incidents;
      return {
        ok: true,
        fetchedAt: incidents.fetchedAt,
        data: toOverview(incidents.data, status.ok ? status.data : null),
      };
    },
    fixture: fixtures.overview,
  });
}

/** The backend has no cluster / node / service / topology endpoint yet, so live has no source. */
export function useInfrastructureView() {
  return useViewData({
    key: ["infrastructure"],
    live: null,
    what: "Cluster, node, service and dependency-topology data",
    fixture: fixtures.infrastructure,
  });
}

/** Whether the backend answers, for the top bar. Fixture mode never asks (the bar shows the demo badge). */
export function useBackendStatus(): ViewState<ServiceStatus> {
  const getStatus = useServerFn(getStatusFn);
  return useViewData({
    key: ["status"],
    live: () => getStatus(),
    fixture: () => undefined,
  });
}
