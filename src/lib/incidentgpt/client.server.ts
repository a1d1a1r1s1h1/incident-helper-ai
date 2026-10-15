/**
 * Server-side client for the IncidentGPT backend's read-only JSON API.
 *
 * SERVER ONLY. It holds the backend's service token, so it must never be imported
 * by a route, component or hook (guard.test.ts enforces that); server functions
 * load it with a dynamic import inside their handlers. The browser only ever talks
 * to this app's own server functions, never to the backend and never with the token.
 *
 * Behaviour that is deliberate:
 * - A failed live request is a failure. It is NEVER answered with sample data.
 * - Recorded fixtures are served only when INCIDENTGPT_API_MODE=fixture is set
 *   explicitly (for the hosted Lovable preview, which cannot reach a local
 *   backend), and every result says `source: "fixture"` so the UI can label it.
 * - Fail-closed configuration: no URL/token, a non-http(s) URL, or an unrecognised
 *   mode is "not_configured", not a guess.
 * - Redirects are not followed: a 3xx means we reached the wrong thing (for
 *   example the backend's login page), not data.
 * - The token is never placed in an error message.
 */
import type { z } from "zod";
import detailFixture from "./fixtures/incident-detail.json";
import eventsFixture from "./fixtures/incident-events.json";
import listFixture from "./fixtures/incidents.json";
import statusFixture from "./fixtures/status.json";
import {
  type ApiFailureKind,
  type DataSource,
  type IncidentDetail,
  type IncidentEventList,
  type IncidentList,
  type ServiceStatus,
  incidentDetailSchema,
  incidentEventListSchema,
  incidentListSchema,
  serviceStatusSchema,
  UUID_PATTERN,
} from "./schemas";

export class IncidentGptError extends Error {
  readonly kind: ApiFailureKind;
  readonly status?: number;

  constructor(kind: ApiFailureKind, message: string, status?: number) {
    super(message);
    this.name = "IncidentGptError";
    this.kind = kind;
    this.status = status;
  }
}

type Env = Record<string, string | undefined>;
type FetchLike = typeof globalThis.fetch;

export type Result<T> = { source: DataSource; data: T };
export type ListOptions = {
  limit?: number;
  state?: "active" | "past" | "all";
  dedupe?: boolean;
  actor?: string;
};
export type EventOptions = { after?: number; limit?: number; actor?: string };

const DEFAULT_TIMEOUT_MS = 8000;
const MAX_ACTOR_LENGTH = 200;

function resolveMode(env: Env): DataSource {
  const raw = (env.INCIDENTGPT_API_MODE ?? "").trim().toLowerCase();
  if (raw === "" || raw === "live") return "live";
  if (raw === "fixture") return "fixture";
  throw new IncidentGptError(
    "not_configured",
    `Unrecognised INCIDENTGPT_API_MODE ${JSON.stringify(raw.slice(0, 20))} (use "live" or "fixture")`,
  );
}

function resolveLive(env: Env): { baseUrl: string; token: string } {
  const rawUrl = (env.INCIDENTGPT_API_URL ?? "").trim();
  const token = (env.INCIDENTGPT_API_TOKEN ?? "").trim();
  if (!rawUrl || !token) {
    throw new IncidentGptError(
      "not_configured",
      "The IncidentGPT API is not configured (set INCIDENTGPT_API_URL and INCIDENTGPT_API_TOKEN)",
    );
  }
  let url: URL;
  try {
    url = new URL(rawUrl);
  } catch {
    throw new IncidentGptError("not_configured", "INCIDENTGPT_API_URL is not a valid URL");
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") {
    throw new IncidentGptError("not_configured", "INCIDENTGPT_API_URL must be an http(s) URL");
  }
  return { baseUrl: `${url.origin}${url.pathname.replace(/\/+$/, "")}`, token };
}

function statusFailure(status: number): IncidentGptError {
  // Messages are fixed text. The backend's own error text is deliberately not
  // forwarded: it is not needed here and could echo something sensitive.
  if (status === 401) {
    return new IncidentGptError(
      "unauthorized",
      "The IncidentGPT backend rejected the service credentials",
      status,
    );
  }
  if (status === 403) {
    return new IncidentGptError("forbidden", "The service token is not allowed to do that", status);
  }
  if (status === 404) return new IncidentGptError("not_found", "Not found", status);
  return new IncidentGptError(
    "upstream",
    `The IncidentGPT backend returned an error (HTTP ${status})`,
    status,
  );
}

function cleanActor(actor: string | undefined): string | undefined {
  if (!actor) return undefined;
  // Drop control characters (a header value must not carry them) by code, not by regex.
  const printable = [...actor].filter((ch) => {
    const code = ch.charCodeAt(0);
    return code >= 0x20 && code !== 0x7f;
  });
  return printable.join("").trim().slice(0, MAX_ACTOR_LENGTH) || undefined;
}

function requireUuid(id: string): void {
  if (!UUID_PATTERN.test(id)) {
    throw new IncidentGptError("bad_request", "That is not a valid incident id");
  }
}

export function createIncidentGptClient(
  options: { env?: Env; fetch?: FetchLike; timeoutMs?: number } = {},
) {
  const env: Env = options.env ?? (process.env as Env);
  const fetchImpl: FetchLike = options.fetch ?? globalThis.fetch;
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;

  async function live<T>(
    config: { baseUrl: string; token: string },
    pathAndQuery: string,
    schema: z.ZodType<T>,
    actor?: string,
  ): Promise<T> {
    const headers: Record<string, string> = {
      Authorization: `Bearer ${config.token}`,
      Accept: "application/json",
    };
    const claimed = cleanActor(actor);
    // A claim for the backend's audit trail only; the backend never trusts it.
    if (claimed) headers["X-IncidentGPT-Actor"] = claimed;

    const controller = new AbortController();
    const timer = setTimeout(
      () => controller.abort(new DOMException("Timed out", "TimeoutError")),
      timeoutMs,
    );
    let response: Response;
    try {
      response = await fetchImpl(`${config.baseUrl}${pathAndQuery}`, {
        method: "GET",
        headers,
        redirect: "manual",
        cache: "no-store",
        signal: controller.signal,
      });
    } catch (error) {
      const name = (error as { name?: string } | null)?.name;
      const timedOut = name === "TimeoutError" || name === "AbortError";
      throw new IncidentGptError(
        "unreachable",
        timedOut ? "The IncidentGPT backend timed out" : "Could not reach the IncidentGPT backend",
      );
    } finally {
      clearTimeout(timer);
    }

    if (response.status >= 300 && response.status < 400) {
      throw new IncidentGptError(
        "bad_response",
        "The IncidentGPT backend sent an unexpected redirect (is INCIDENTGPT_API_URL pointing at the API?)",
        response.status,
      );
    }
    if (!response.ok) throw statusFailure(response.status);

    let body: unknown;
    try {
      body = await response.json();
    } catch {
      throw new IncidentGptError(
        "bad_response",
        "The IncidentGPT backend sent a response that is not JSON",
      );
    }
    const parsed = schema.safeParse(body);
    if (!parsed.success) {
      throw new IncidentGptError(
        "bad_response",
        "The IncidentGPT backend's response did not match the expected contract",
      );
    }
    return parsed.data;
  }

  /** Runs `fromLive` against the backend, or `fromFixture` if fixtures were explicitly enabled. */
  async function dispatch<T>(
    fromLive: (config: { baseUrl: string; token: string }) => Promise<T>,
    fromFixture: () => T,
  ): Promise<Result<T>> {
    if (resolveMode(env) === "fixture") return { source: "fixture", data: fromFixture() };
    return { source: "live", data: await fromLive(resolveLive(env)) };
  }

  const fixtureIncidentId = detailFixture.summary.incident_id;
  const notRecorded = () =>
    new IncidentGptError("not_found", "Not found (this sample data has no such incident)");

  return {
    getStatus(): Promise<Result<ServiceStatus>> {
      return dispatch(
        (config) => live(config, "/api/v1/status", serviceStatusSchema),
        () => serviceStatusSchema.parse(statusFixture),
      );
    },

    listIncidents(opts: ListOptions = {}): Promise<Result<IncidentList>> {
      const limit = Math.min(200, Math.max(1, Math.trunc(opts.limit ?? 50)));
      const state = opts.state ?? "all";
      const dedupe = opts.dedupe ?? true;
      return dispatch(
        (config) =>
          live(
            config,
            `/api/v1/incidents?limit=${limit}&state=${state}&dedupe=${dedupe}`,
            incidentListSchema,
            opts.actor,
          ),
        () => {
          const recorded = incidentListSchema.parse(listFixture);
          const items = recorded.items
            .filter((i) => state === "all" || i.state === state)
            .slice(0, limit);
          return { ...recorded, items };
        },
      );
    },

    async getIncident(
      incidentId: string,
      opts: { actor?: string } = {},
    ): Promise<Result<IncidentDetail>> {
      requireUuid(incidentId);
      return dispatch(
        (config) =>
          live(config, `/api/v1/incidents/${incidentId}`, incidentDetailSchema, opts.actor),
        () => {
          // Only the incident that was actually recorded: never invent another.
          if (incidentId.toLowerCase() !== fixtureIncidentId) throw notRecorded();
          return incidentDetailSchema.parse(detailFixture);
        },
      );
    },

    async listIncidentEvents(
      incidentId: string,
      opts: EventOptions = {},
    ): Promise<Result<IncidentEventList>> {
      requireUuid(incidentId);
      const after = Math.max(0, Math.trunc(opts.after ?? 0));
      const limit = Math.min(500, Math.max(1, Math.trunc(opts.limit ?? 200)));
      return dispatch(
        (config) =>
          live(
            config,
            `/api/v1/incidents/${incidentId}/events?after=${after}&limit=${limit}`,
            incidentEventListSchema,
            opts.actor,
          ),
        () => {
          if (incidentId.toLowerCase() !== fixtureIncidentId) throw notRecorded();
          const recorded = incidentEventListSchema.parse(eventsFixture);
          const items = recorded.items.filter((e) => e.event_id > after).slice(0, limit);
          return { ...recorded, items, next_after: items.at(-1)?.event_id ?? after };
        },
      );
    },
  };
}
