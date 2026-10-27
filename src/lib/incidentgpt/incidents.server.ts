/**
 * Server-only operations behind the IncidentGPT server functions.
 *
 * Kept in a `.server.ts` module and loaded only from inside each server function's
 * handler body (see incidents.functions.ts): the build strips handler bodies from
 * the browser bundle, so nothing here -- the backend client and its token handling --
 * ever ships to the browser. A top-level import of this file
 * from a `.functions.ts` file would defeat that, which is why the bundle check
 * (scripts/check-bundle.mjs) exists.
 */
import {
  createIncidentGptClient,
  IncidentGptError,
  type EventOptions,
  type ListOptions,
} from "./client.server";
import type { ApiResult } from "./schemas";

type Client = ReturnType<typeof createIncidentGptClient>;

/** Runs a backend call and returns a typed result. A failure stays a failure: sample data never replaces it. */
export async function respond<T>(call: (client: Client) => Promise<T>): Promise<ApiResult<T>> {
  try {
    const data = await call(createIncidentGptClient());
    return { ok: true, fetchedAt: new Date().toISOString(), data };
  } catch (error) {
    if (error instanceof IncidentGptError) {
      return {
        ok: false,
        error: { kind: error.kind, message: error.message, status: error.status },
      };
    }
    console.error("Unexpected error talking to IncidentGPT", error);
    return {
      ok: false,
      error: { kind: "upstream", message: "Unexpected error talking to IncidentGPT" },
    };
  }
}

export const getStatus = () => respond((client) => client.getStatus());

export const getInfrastructure = (actor: string) =>
  respond((client) => client.getInfrastructure({ actor }));

export const getResourceMetrics = (options: { minutes?: number }, actor: string) =>
  respond((client) => client.getResourceMetrics({ ...options, actor }));

export const listIncidents = (options: Omit<ListOptions, "actor">, actor: string) =>
  respond((client) => client.listIncidents({ ...options, actor }));

export const getIncident = (incidentId: string, actor: string) =>
  respond((client) => client.getIncident(incidentId, { actor }));

export const getIncidentMetrics = (incidentId: string, actor: string) =>
  respond((client) => client.getIncidentMetrics(incidentId, { actor }));

export const listIncidentEvents = (
  incidentId: string,
  options: Omit<EventOptions, "actor">,
  actor: string,
) => respond((client) => client.listIncidentEvents(incidentId, { ...options, actor }));
