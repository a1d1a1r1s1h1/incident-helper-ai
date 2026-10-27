/**
 * Server-side client for the IncidentGPT backend's read-only JSON API.
 *
 * SERVER ONLY. It holds the backend's service token, so it must never be imported
 * by a route, component or hook (guard.test.ts enforces that); server functions
 * load it with a dynamic import inside their handlers. The browser only ever talks
 * to this app's own server functions, never to the backend and never with the token.
 *
 * Behaviour that is deliberate:
 * - A failed request is a failure. It is NEVER answered with sample data. There is
 *   no fixture path on the server at all: demo data is a browser-side, explicitly
 *   enabled mode (VITE_INCIDENTGPT_FIXTURES, see data-mode.tsx) that makes no
 *   backend request in the first place.
 * - Fail-closed configuration: no URL/token, a non-http(s) URL, or a leftover
 *   INCIDENTGPT_API_MODE (the retired server-side fixture switch) is
 *   "not_configured", not a guess.
 * - Redirects are not followed: a 3xx means we reached the wrong thing (for
 *   example the backend's login page), not data.
 * - The token is never placed in an error message.
 */
import type { z } from "zod";
import {
  type ApiFailureKind,
  type IncidentDetail,
  type IncidentEventList,
  type IncidentList,
  type IncidentMetrics,
  type Infrastructure,
  type ResourceMetrics,
  type ServiceStatus,
  incidentDetailSchema,
  incidentEventListSchema,
  incidentListSchema,
  incidentMetricsSchema,
  infrastructureSchema,
  resourceMetricsSchema,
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

export type ListOptions = {
  limit?: number;
  state?: "active" | "past" | "all";
  dedupe?: boolean;
  actor?: string;
};
export type EventOptions = { after?: number; limit?: number; actor?: string };

const DEFAULT_TIMEOUT_MS = 8000;
const MAX_ACTOR_LENGTH = 200;

/** The server-side fixture switch is retired; a leftover value must not be silently ignored. */
function rejectRetiredMode(env: Env): void {
  if ((env.INCIDENTGPT_API_MODE ?? "").trim() !== "") {
    throw new IncidentGptError(
      "not_configured",
      "INCIDENTGPT_API_MODE is no longer supported. Unset it; demo data is enabled in the browser with VITE_INCIDENTGPT_FIXTURES (see AGENTS.md)",
    );
  }
}

function resolveLive(env: Env): { baseUrl: string; token: string } {
  rejectRetiredMode(env);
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
  // What a tunnel or its gateway answers when the machine behind it is off or the API is down
  // (Cloudflare: 502/504, and 530 for "tunnel not connected"): the backend is unreachable, which
  // the app shows as disconnected, not as a generic error.
  if (status === 502 || status === 504 || status === 530) {
    return new IncidentGptError(
      "unreachable",
      "The IncidentGPT backend is not reachable (the machine running it, its gateway or its tunnel may be offline)",
      status,
    );
  }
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
      // A header, not fetch's `cache` option: Cloudflare Workers (where this runs when hosted)
      // do not reliably support that option. The gateway also answers `Cache-Control: no-store`.
      "Cache-Control": "no-cache",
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

  return {
    async getStatus(): Promise<ServiceStatus> {
      return live(resolveLive(env), "/api/v1/status", serviceStatusSchema);
    },

    async getInfrastructure(opts: { actor?: string } = {}): Promise<Infrastructure> {
      return live(resolveLive(env), "/api/v1/infrastructure", infrastructureSchema, opts.actor);
    },

    async getResourceMetrics(
      opts: { minutes?: number; actor?: string } = {},
    ): Promise<ResourceMetrics> {
      // The window is 1-180 minutes (the backend's and the gateway's limit); anything else,
      // including NaN, is brought into range rather than sent.
      const asked = Number.isFinite(opts.minutes) ? Math.trunc(opts.minutes!) : 30;
      const minutes = Math.min(180, Math.max(1, asked));
      return live(
        resolveLive(env),
        `/api/v1/metrics/resources?minutes=${minutes}`,
        resourceMetricsSchema,
        opts.actor,
      );
    },

    async listIncidents(opts: ListOptions = {}): Promise<IncidentList> {
      const limit = Math.min(200, Math.max(1, Math.trunc(opts.limit ?? 50)));
      const state = opts.state ?? "all";
      const dedupe = opts.dedupe ?? true;
      return live(
        resolveLive(env),
        `/api/v1/incidents?limit=${limit}&state=${state}&dedupe=${dedupe}`,
        incidentListSchema,
        opts.actor,
      );
    },

    async getIncident(incidentId: string, opts: { actor?: string } = {}): Promise<IncidentDetail> {
      requireUuid(incidentId);
      return live(
        resolveLive(env),
        `/api/v1/incidents/${incidentId}`,
        incidentDetailSchema,
        opts.actor,
      );
    },

    /** One incident's own numbers (Prometheus, via the backend). Takes no query: nothing to smuggle. */
    async getIncidentMetrics(
      incidentId: string,
      opts: { actor?: string } = {},
    ): Promise<IncidentMetrics> {
      requireUuid(incidentId);
      return live(
        resolveLive(env),
        `/api/v1/incidents/${incidentId}/metrics`,
        incidentMetricsSchema,
        opts.actor,
      );
    },

    async listIncidentEvents(
      incidentId: string,
      opts: EventOptions = {},
    ): Promise<IncidentEventList> {
      requireUuid(incidentId);
      const after = Math.max(0, Math.trunc(opts.after ?? 0));
      const limit = Math.min(500, Math.max(1, Math.trunc(opts.limit ?? 200)));
      return live(
        resolveLive(env),
        `/api/v1/incidents/${incidentId}/events?after=${after}&limit=${limit}`,
        incidentEventListSchema,
        opts.actor,
      );
    },
  };
}
