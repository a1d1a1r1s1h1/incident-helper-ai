/**
 * Server-only operations behind the IncidentGPT server functions.
 *
 * Kept in a `.server.ts` module and loaded only from inside each server function's
 * handler body (see incidents.functions.ts): the build strips handler bodies from
 * the browser bundle, so nothing here -- the backend client, its token handling, the
 * recorded fixtures -- ever ships to the browser. A top-level import of this file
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
type Outcome<T> = { source: "live" | "fixture"; data: T };

/** Runs a backend call and returns a typed result. A failure stays a failure: sample data never replaces it. */
export async function respond<T>(
  call: (client: Client) => Promise<Outcome<T>>,
): Promise<ApiResult<T>> {
  try {
    const outcome = await call(createIncidentGptClient());
    return {
      ok: true,
      source: outcome.source,
      fetchedAt: new Date().toISOString(),
      data: outcome.data,
    };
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

export const listIncidents = (options: Omit<ListOptions, "actor">, actor: string) =>
  respond((client) => client.listIncidents({ ...options, actor }));

export const getIncident = (incidentId: string, actor: string) =>
  respond((client) => client.getIncident(incidentId, { actor }));

export const listIncidentEvents = (
  incidentId: string,
  options: Omit<EventOptions, "actor">,
  actor: string,
) => respond((client) => client.listIncidentEvents(incidentId, { ...options, actor }));
