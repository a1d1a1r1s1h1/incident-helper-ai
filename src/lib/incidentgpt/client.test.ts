import { describe, expect, it, vi } from "vitest";
import { createIncidentGptClient, IncidentGptError } from "./client.server";
import detail from "./fixtures/incident-detail.json";
import events from "./fixtures/incident-events.json";
import incidentMetrics from "./fixtures/incident-metrics-memory.json";
import infrastructure from "./fixtures/infrastructure.json";
import incidents from "./fixtures/incidents.json";
import metrics from "./fixtures/metrics-resources.json";
import status from "./fixtures/status.json";

const TOKEN = "t".repeat(48);
const LIVE = { INCIDENTGPT_API_URL: "http://localhost:8000", INCIDENTGPT_API_TOKEN: TOKEN };
const ID = detail.summary.incident_id;

const json = (body: unknown, code = 200) =>
  new Response(JSON.stringify(body), {
    status: code,
    headers: { "content-type": "application/json" },
  });

const fetchReturning = (response: Response | (() => Response)) =>
  // A fresh response per call: a body can only be read once.
  vi.fn(async () => (typeof response === "function" ? response() : response.clone()));

function liveClient(response: Response | (() => Response), env: Record<string, string> = LIVE) {
  const fetch = fetchReturning(response);
  return {
    fetch,
    client: createIncidentGptClient({ env, fetch: fetch as unknown as typeof globalThis.fetch }),
  };
}

async function failureOf(promise: Promise<unknown>): Promise<IncidentGptError> {
  try {
    await promise;
  } catch (error) {
    expect(error).toBeInstanceOf(IncidentGptError);
    return error as IncidentGptError;
  }
  throw new Error("expected the call to fail");
}

describe("configuration fails closed", () => {
  it("is not configured with nothing set, and makes no request", async () => {
    const { client, fetch } = liveClient(json(incidents), {});
    expect((await failureOf(client.listIncidents())).kind).toBe("not_configured");
    expect(fetch).not.toHaveBeenCalled();
  });

  it("needs both the URL and the token", async () => {
    const partial: Record<string, string>[] = [
      { INCIDENTGPT_API_URL: "http://localhost:8000" },
      { INCIDENTGPT_API_TOKEN: TOKEN },
    ];
    for (const env of partial) {
      const { client, fetch } = liveClient(json(incidents), env);
      expect((await failureOf(client.listIncidents())).kind).toBe("not_configured");
      expect(fetch).not.toHaveBeenCalled();
    }
  });

  it("refuses a URL that is not http(s)", async () => {
    for (const url of ["file:///etc/passwd", "ftp://host", "javascript:alert(1)", "not a url"]) {
      const { client, fetch } = liveClient(json(incidents), { ...LIVE, INCIDENTGPT_API_URL: url });
      expect((await failureOf(client.listIncidents())).kind).toBe("not_configured");
      expect(fetch).not.toHaveBeenCalled();
    }
  });

  it("rejects the retired server-side fixture switch instead of silently ignoring it", async () => {
    for (const mode of ["fixture", "demo", "live"]) {
      const { client, fetch } = liveClient(json(incidents), {
        ...LIVE,
        INCIDENTGPT_API_MODE: mode,
      });
      const error = await failureOf(client.listIncidents());
      expect(error.kind).toBe("not_configured");
      expect(error.message).toMatch(/VITE_INCIDENTGPT_FIXTURES/);
      expect(fetch).not.toHaveBeenCalled();
    }
  });

  it("treats an empty mode as unset", async () => {
    const { client, fetch } = liveClient(json(incidents), { ...LIVE, INCIDENTGPT_API_MODE: "  " });
    expect((await client.listIncidents()).items.length).toBe(incidents.items.length);
    expect(fetch).toHaveBeenCalledOnce();
  });
});

describe("a live request", () => {
  it("returns the parsed backend data", async () => {
    const { client } = liveClient(json(incidents));
    const result = await client.listIncidents();
    expect(result.items.length).toBe(incidents.items.length);
  });

  it("sends the token, the actor claim, and refuses to follow redirects", async () => {
    const { client, fetch } = liveClient(json(incidents));
    await client.listIncidents({ limit: 20, state: "active", actor: "operator@example.com" });
    const [url, init] = fetch.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("http://localhost:8000/api/v1/incidents?limit=20&state=active&dedupe=true");
    const headers = new Headers(init.headers);
    expect(headers.get("authorization")).toBe(`Bearer ${TOKEN}`);
    expect(headers.get("x-incidentgpt-actor")).toBe("operator@example.com");
    expect(init.method).toBe("GET");
    expect(init.redirect).toBe("manual");
    // Not fetch's `cache` option (unreliable on Cloudflare Workers, where this runs when hosted):
    expect(init.cache).toBeUndefined();
    expect(headers.get("cache-control")).toBe("no-cache");
    expect(init.signal).toBeInstanceOf(AbortSignal);
  });

  it("omits the actor claim when there is none, and cleans one that has control characters", async () => {
    const { client, fetch } = liveClient(json(incidents));
    await client.listIncidents();
    expect(
      new Headers((fetch.mock.calls[0] as unknown as [string, RequestInit])[1].headers).has(
        "x-incidentgpt-actor",
      ),
    ).toBe(false);
    await client.listIncidents({ actor: "op\nerator@x.com\t" });
    expect(
      new Headers((fetch.mock.calls[1] as unknown as [string, RequestInit])[1].headers).get(
        "x-incidentgpt-actor",
      ),
    ).toBe("operator@x.com");
  });

  it("tolerates a trailing slash on the base URL", async () => {
    const { client, fetch } = liveClient(json(status), {
      ...LIVE,
      INCIDENTGPT_API_URL: "http://localhost:8000/",
    });
    await client.getStatus();
    expect((fetch.mock.calls[0] as unknown as [string])[0]).toBe(
      "http://localhost:8000/api/v1/status",
    );
  });

  it("fetches one incident and its events", async () => {
    const one = liveClient(json(detail));
    expect((await one.client.getIncident(ID)).summary.incident_id).toBe(ID);
    expect((one.fetch.mock.calls[0] as unknown as [string])[0]).toBe(
      `http://localhost:8000/api/v1/incidents/${ID}`,
    );

    const timeline = liveClient(json(events));
    await timeline.client.listIncidentEvents(ID, { after: 5, limit: 100 });
    expect((timeline.fetch.mock.calls[0] as unknown as [string])[0]).toBe(
      `http://localhost:8000/api/v1/incidents/${ID}/events?after=5&limit=100`,
    );
  });

  it("fetches an incident's own metrics with no query, and validates what comes back", async () => {
    const { client, fetch } = liveClient(json(incidentMetrics));
    const result = await client.getIncidentMetrics(ID);
    expect(result.series.map((s) => s.name)).toContain("memory_ratio");
    expect((fetch.mock.calls[0] as unknown as [string])[0]).toBe(
      `http://localhost:8000/api/v1/incidents/${ID}/metrics`,
    );
    // A body that is not the contract is refused loudly, never rendered.
    const broken = liveClient(json({ ...incidentMetrics, series: "none" }));
    expect((await failureOf(broken.client.getIncidentMetrics(ID))).kind).toBe("bad_response");
  });

  it("refuses an id that is not a UUID for the metrics too, before any request", async () => {
    const { client, fetch } = liveClient(json(incidentMetrics));
    expect((await failureOf(client.getIncidentMetrics("../../etc/passwd"))).kind).toBe(
      "bad_request",
    );
    expect(fetch).not.toHaveBeenCalled();
  });

  it("refuses an incident id that is not a UUID before making any request", async () => {
    for (const bad of [
      "../../etc/passwd",
      "123",
      "",
      "f40186c7-b18a-44cc-a23d-e1df155be8a3/../x",
    ]) {
      const { client, fetch } = liveClient(json(detail));
      expect((await failureOf(client.getIncident(bad))).kind).toBe("bad_request");
      expect(fetch).not.toHaveBeenCalled();
    }
  });
});

describe("a live failure is reported as a failure -- never replaced with sample data", () => {
  it.each([
    [401, "unauthorized"],
    [403, "forbidden"],
    [404, "not_found"],
    [500, "upstream"],
    [503, "upstream"],
  ])("maps HTTP %i to %s", async (code, kind) => {
    const { client } = liveClient(() => json({ detail: "from the backend" }, code));
    const error = await failureOf(client.listIncidents());
    expect(error.kind).toBe(kind);
    expect(error.status).toBe(code);
  });

  it("does not follow a redirect to the login page", async () => {
    const { client } = liveClient(
      () => new Response(null, { status: 303, headers: { location: "/login?next=%2F" } }),
    );
    const error = await failureOf(client.listIncidents());
    expect(error.kind).toBe("bad_response");
    expect(error.message).toMatch(/redirect/i);
  });

  it("reports an unreachable backend as a failure, with no data", async () => {
    const fetch = vi.fn(async () => {
      throw new TypeError("fetch failed");
    });
    const client = createIncidentGptClient({
      env: LIVE,
      fetch: fetch as unknown as typeof globalThis.fetch,
    });
    expect((await failureOf(client.listIncidents())).kind).toBe("unreachable");
    expect((await failureOf(client.getIncident(ID))).kind).toBe("unreachable");
  });

  it("reports a timeout as unreachable and says so", async () => {
    const fetch = vi.fn(async () => {
      throw new DOMException("The operation timed out.", "TimeoutError");
    });
    const client = createIncidentGptClient({
      env: LIVE,
      fetch: fetch as unknown as typeof globalThis.fetch,
    });
    const error = await failureOf(client.listIncidents());
    expect(error.kind).toBe("unreachable");
    expect(error.message).toMatch(/timed out/i);
  });

  it("rejects a body that is not JSON, or not the contract", async () => {
    const notJson = liveClient(() => new Response("<html>oops</html>", { status: 200 }));
    expect((await failureOf(notJson.client.listIncidents())).kind).toBe("bad_response");

    const wrongShape = liveClient(json({ items: [{ nope: true }], counts: {}, as_of: "x" }));
    expect((await failureOf(wrongShape.client.listIncidents())).kind).toBe("bad_response");
  });

  it("never puts the token in an error message", async () => {
    const attempts = [
      liveClient(() => json({ detail: `bad token ${TOKEN}` }, 401)),
      liveClient(() => json({ detail: TOKEN }, 500)),
    ];
    for (const { client } of attempts) {
      const error = await failureOf(client.listIncidents());
      expect(error.message).not.toContain(TOKEN);
      expect(JSON.stringify(error)).not.toContain(TOKEN);
    }
  });
});

describe("when the machine behind the tunnel is off", () => {
  // Cloudflare answers 530 (tunnel not connected), and the gateway 502/504 when the API is down.
  it.each([502, 504, 530])(
    "treats HTTP %i as an unreachable backend, not a generic error",
    async (code) => {
      const { client } = liveClient(
        () => new Response("<html>Cloudflare Tunnel error</html>", { status: code }),
      );
      const error = await failureOf(client.listIncidents());
      expect(error.kind).toBe("unreachable");
      expect(error.status).toBe(code);
      expect(error.message).toMatch(/not reachable/);
      expect(error.message).not.toMatch(/cloudflare|html/i); // the body is never forwarded
    },
  );

  it("still treats 503 (the API says its database is down) as an upstream error", async () => {
    const { client } = liveClient(() => json({ detail: "backend unavailable" }, 503));
    expect((await failureOf(client.listIncidents())).kind).toBe("upstream");
  });

  it("keeps 401 as a rejected credential, so a wrong gateway token is not shown as 'offline'", async () => {
    const { client } = liveClient(() => json({ detail: "invalid or missing credentials" }, 401));
    expect((await failureOf(client.listIncidents())).kind).toBe("unauthorized");
  });

  it("never answers with data, and the token is not in the message", async () => {
    const { client } = liveClient(() => new Response("down", { status: 530 }));
    const error = await failureOf(client.getStatus());
    expect(JSON.stringify(error)).not.toContain(TOKEN);
    expect(error.message).not.toContain("down");
  });
});

describe("there is no server-side fixture mode", () => {
  it("never answers a failed request with recorded data", async () => {
    const down = vi.fn(async () => {
      throw new TypeError("fetch failed");
    });
    const client = createIncidentGptClient({
      env: LIVE,
      fetch: down as unknown as typeof globalThis.fetch,
    });
    await expect(client.listIncidents()).rejects.toMatchObject({ kind: "unreachable" });
    await expect(client.getIncident(ID)).rejects.toMatchObject({ kind: "unreachable" });
    await expect(client.listIncidentEvents(ID)).rejects.toMatchObject({ kind: "unreachable" });
    await expect(client.getIncidentMetrics(ID)).rejects.toMatchObject({ kind: "unreachable" });
    await expect(client.getStatus()).rejects.toMatchObject({ kind: "unreachable" });
  });

  it("makes a request for an id it was never recorded under, rather than answering from a sample", async () => {
    const unknown = "00000000-0000-4000-8000-000000000000";
    const { client, fetch } = liveClient(json({ detail: "nope" }, 404));
    expect((await failureOf(client.getIncident(unknown))).kind).toBe("not_found");
    expect(fetch).toHaveBeenCalledOnce();
  });
});

describe("the telemetry requests", () => {
  const urlOf = (fetch: ReturnType<typeof fetchReturning>, call = 0) =>
    (fetch.mock.calls[call] as unknown as [string])[0];

  it("reads the infrastructure from its own route, with the token and the actor", async () => {
    const { client, fetch } = liveClient(json(infrastructure));
    const result = await client.getInfrastructure({ actor: "operator@example.com" });
    expect(result.namespace).toBe(infrastructure.namespace);
    expect(urlOf(fetch)).toBe("http://localhost:8000/api/v1/infrastructure");
    const [, init] = fetch.mock.calls[0] as unknown as [string, RequestInit];
    const headers = new Headers(init.headers);
    expect(headers.get("authorization")).toBe(`Bearer ${TOKEN}`);
    expect(headers.get("x-incidentgpt-actor")).toBe("operator@example.com");
    expect(init.method).toBe("GET");
    expect(init.redirect).toBe("manual");
  });

  it("reads the resource metrics for 30 minutes unless asked otherwise", async () => {
    const { client, fetch } = liveClient(json(metrics));
    const result = await client.getResourceMetrics();
    expect(result.cpu?.nodes.length).toBeGreaterThan(0);
    expect(urlOf(fetch)).toBe("http://localhost:8000/api/v1/metrics/resources?minutes=30");
  });

  it("keeps the window inside what the backend and the gateway accept", async () => {
    const { client, fetch } = liveClient(json(metrics));
    const asked = [0, -5, 1000, 2.9, Number.NaN, Number.POSITIVE_INFINITY];
    for (const minutes of asked) await client.getResourceMetrics({ minutes });
    expect(asked.map((_, call) => urlOf(fetch, call).split("minutes=")[1])).toEqual([
      "1",
      "1",
      "180",
      "2",
      "30",
      "30",
    ]);
  });

  it("reports an unreachable backend or a bad body as a failure, never as data", async () => {
    const down = vi.fn(async () => {
      throw new TypeError("fetch failed");
    });
    const unreachable = createIncidentGptClient({
      env: LIVE,
      fetch: down as unknown as typeof globalThis.fetch,
    });
    await expect(unreachable.getInfrastructure()).rejects.toMatchObject({ kind: "unreachable" });
    await expect(unreachable.getResourceMetrics()).rejects.toMatchObject({ kind: "unreachable" });

    const { client: wrong } = liveClient(json({ not: "the contract" }));
    expect((await failureOf(wrong.getInfrastructure())).kind).toBe("bad_response");
    expect((await failureOf(wrong.getResourceMetrics())).kind).toBe("bad_response");
  });

  it("treats a tunnel that is down (Cloudflare 530) as unreachable, with no data", async () => {
    const { client } = liveClient(() => new Response("<html>error 1033</html>", { status: 530 }));
    expect((await failureOf(client.getInfrastructure())).kind).toBe("unreachable");
    expect((await failureOf(client.getResourceMetrics())).kind).toBe("unreachable");
  });

  it("is not configured with nothing set, and makes no request", async () => {
    const { client, fetch } = liveClient(json(infrastructure), {});
    expect((await failureOf(client.getInfrastructure())).kind).toBe("not_configured");
    expect((await failureOf(client.getResourceMetrics())).kind).toBe("not_configured");
    expect(fetch).not.toHaveBeenCalled();
  });
});
