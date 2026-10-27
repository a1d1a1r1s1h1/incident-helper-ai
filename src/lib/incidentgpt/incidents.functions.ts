/**
 * Server functions the browser calls for IncidentGPT data.
 *
 * Every one is declared with the requireOperator middleware: a signed-in Supabase
 * session AND an allowlisted, verified operator email, both enforced here on the
 * server. The browser never receives the backend's URL or token; this file ships to
 * the browser only as RPC stubs.
 *
 * They return a typed result: `{ ok: true, fetchedAt, data }` or `{ ok: false, error }`.
 * A failed backend request is returned as a failure. It is never replaced with
 * sample data; demo data is a separate, explicit, browser-side mode that never
 * calls these at all (src/lib/incidentgpt/data-mode.tsx).
 */
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireOperator } from "./operator-middleware";
import {
  UUID_PATTERN,
  type ApiResult,
  type IncidentDetail,
  type IncidentEventList,
  type IncidentList,
  type IncidentMetrics,
  type Infrastructure,
  type ResourceMetrics,
  type ServiceStatus,
} from "./schemas";

// The backend client holds the service token, so each handler loads
// ./incidents.server with a dynamic import INSIDE its own body. The build strips
// handler bodies from the browser bundle; anything imported at the top of this file
// (or used by a helper function out here) would ship to the browser instead.
// guard.test.ts and scripts/check-bundle.mjs both enforce this.

const incidentId = z.string().regex(UUID_PATTERN, "not a valid incident id");

export const getStatusFn = createServerFn({ method: "POST" })
  .middleware([requireOperator])
  .handler(async (): Promise<ApiResult<ServiceStatus>> => {
    const { getStatus } = await import("./incidents.server");
    return getStatus();
  });

export const getInfrastructureFn = createServerFn({ method: "POST" })
  .middleware([requireOperator])
  .handler(async ({ context }): Promise<ApiResult<Infrastructure>> => {
    const { getInfrastructure } = await import("./incidents.server");
    return getInfrastructure(context.operatorEmail);
  });

export const getResourceMetricsFn = createServerFn({ method: "POST" })
  .middleware([requireOperator])
  .inputValidator((d: unknown) =>
    z.object({ minutes: z.number().int().min(1).max(180).default(30) }).parse(d ?? {}),
  )
  .handler(async ({ data, context }): Promise<ApiResult<ResourceMetrics>> => {
    const { getResourceMetrics } = await import("./incidents.server");
    return getResourceMetrics({ minutes: data.minutes }, context.operatorEmail);
  });

export const listIncidentsFn = createServerFn({ method: "POST" })
  .middleware([requireOperator])
  .inputValidator((d: unknown) =>
    z
      .object({
        state: z.enum(["active", "past", "all"]).default("all"),
        limit: z.number().int().min(1).max(200).default(50),
      })
      .parse(d ?? {}),
  )
  .handler(async ({ data, context }): Promise<ApiResult<IncidentList>> => {
    const { listIncidents } = await import("./incidents.server");
    return listIncidents(data, context.operatorEmail);
  });

export const getIncidentFn = createServerFn({ method: "POST" })
  .middleware([requireOperator])
  .inputValidator((d: unknown) => z.object({ incidentId }).parse(d))
  .handler(async ({ data, context }): Promise<ApiResult<IncidentDetail>> => {
    const { getIncident } = await import("./incidents.server");
    return getIncident(data.incidentId, context.operatorEmail);
  });

export const getIncidentMetricsFn = createServerFn({ method: "POST" })
  .middleware([requireOperator])
  .inputValidator((d: unknown) => z.object({ incidentId }).parse(d))
  .handler(async ({ data, context }): Promise<ApiResult<IncidentMetrics>> => {
    const { getIncidentMetrics } = await import("./incidents.server");
    return getIncidentMetrics(data.incidentId, context.operatorEmail);
  });

export const listIncidentEventsFn = createServerFn({ method: "POST" })
  .middleware([requireOperator])
  .inputValidator((d: unknown) =>
    z.object({ incidentId, after: z.number().int().min(0).default(0) }).parse(d),
  )
  .handler(async ({ data, context }): Promise<ApiResult<IncidentEventList>> => {
    const { listIncidentEvents } = await import("./incidents.server");
    return listIncidentEvents(data.incidentId, { after: data.after }, context.operatorEmail);
  });
