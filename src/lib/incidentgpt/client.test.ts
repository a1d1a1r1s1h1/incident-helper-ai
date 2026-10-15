import { describe, expect, it, vi } from "vitest";
import { createIncidentGptClient, IncidentGptError } from "./client.server";
import detail from "./fixtures/incident-detail.json";
import events from "./fixtures/incident-events.json";
import incidents from "./fixtures/incidents.json";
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

  it("treats an unrecognised mode as a misconfiguration, never as fixtures", async () => {
    const { client, fetch } = liveClient(json(incidents), {
      ...LIVE,
      INCIDENTGPT_API_MODE: "demo",
    });
    expect((await failureOf(client.listIncidents())).kind).toBe("not_configured");
    expect(fetch).not.toHaveBeenCalled();
  });
});

describe("a live request", () => {
  it("returns parsed data labelled as live", async () => {
    const { client } = liveClient(json(incidents));
    const result = await client.listIncidents();
    expect(result.source).toBe("live");
    expect(result.data.items.length).toBe(incidents.items.length);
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
    expect(init.cache).toBe("no-store");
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
    expect((await one.client.getIncident(ID)).data.summary.incident_id).toBe(ID);
    expect((one.fetch.mock.calls[0] as unknown as [string])[0]).toBe(
      `http://localhost:8000/api/v1/incidents/${ID}`,
    );

    const timeline = liveClient(json(events));
    await timeline.client.listIncidentEvents(ID, { after: 5, limit: 100 });
    expect((timeline.fetch.mock.calls[0] as unknown as [string])[0]).toBe(
      `http://localhost:8000/api/v1/incidents/${ID}/events?after=5&limit=100`,
    );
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

  it("reports an unreachable backend, even though fixtures exist", async () => {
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

describe("fixture mode is explicit, labelled, and read-only", () => {
  const FIXTURE = { INCIDENTGPT_API_MODE: "fixture" };

  it("serves the recorded responses, labelled as fixtures, with no network", async () => {
    const { client, fetch } = liveClient(json({}), FIXTURE);
    const list = await client.listIncidents();
    expect(list.source).toBe("fixture");
    expect(list.data.items.length).toBe(incidents.items.length);
    expect((await client.getIncident(ID)).source).toBe("fixture");
    expect((await client.listIncidentEvents(ID)).source).toBe("fixture");
    expect((await client.getStatus()).source).toBe("fixture");
    expect(fetch).not.toHaveBeenCalled();
  });

  it("does not need, and ignores, a backend URL or token", async () => {
    const { client, fetch } = liveClient(json({}), { ...LIVE, ...FIXTURE });
    expect((await client.listIncidents()).source).toBe("fixture");
    expect(fetch).not.toHaveBeenCalled();
  });

  it("accepts the mode in any case with surrounding spaces", async () => {
    const { client } = liveClient(json({}), { INCIDENTGPT_API_MODE: "  FIXTURE " });
    expect((await client.listIncidents()).source).toBe("fixture");
  });

  it("does not invent an incident it never recorded", async () => {
    const { client } = liveClient(json({}), FIXTURE);
    const unknown = "00000000-0000-4000-8000-000000000000";
    expect((await failureOf(client.getIncident(unknown))).kind).toBe("not_found");
    expect((await failureOf(client.listIncidentEvents(unknown))).kind).toBe("not_found");
  });

  it("is off unless asked for: the default mode is live", async () => {
    const { client, fetch } = liveClient(json(incidents), { ...LIVE, INCIDENTGPT_API_MODE: "" });
    expect((await client.listIncidents()).source).toBe("live");
    expect(fetch).toHaveBeenCalledOnce();
  });
});
