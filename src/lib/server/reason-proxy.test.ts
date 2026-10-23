import { afterEach, describe, expect, it, vi } from "vitest";
import {
  DEFAULT_REASONING_MODEL,
  MAX_BODY_BYTES,
  MAX_TOKENS,
  createRateLimiter,
  handleReasonRequest,
} from "./reason-proxy";

const TOKEN = "shared-secret-token";
const GATEWAY_KEY = "lovable-gateway-key";
const ENV = { INCIDENTGPT_REASONING_PROXY_TOKEN: TOKEN, LOVABLE_API_KEY: GATEWAY_KEY };

const OK = {
  id: "x",
  model: "google/gemini-3.8-flash",
  choices: [{ finish_reason: "stop", message: { role: "assistant", content: "ok" } }],
  usage: { prompt_tokens: 3, completion_tokens: 1 },
};

function post(
  body: unknown,
  headers: Record<string, string> = { authorization: `Bearer ${TOKEN}` },
) {
  return new Request("https://app.test/api/reason", {
    method: "POST",
    headers: { "content-type": "application/json", ...headers },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });
}

function gateway(status = 200, body: unknown = OK) {
  return vi.fn(async (_url: unknown, _init?: RequestInit) => Response.json(body, { status }));
}

const MESSAGES = [{ role: "user", content: "hello" }];

afterEach(() => vi.restoreAllMocks());

describe("authentication comes first and fails closed", () => {
  it("is unavailable, and calls nothing, when the shared token is not configured", async () => {
    const fetchImpl = gateway();
    const res = await handleReasonRequest(post({ messages: MESSAGES }), {
      env: { LOVABLE_API_KEY: GATEWAY_KEY },
      fetchImpl,
    });
    expect(res.status).toBe(503);
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it.each([
    ["no authorization header", {}],
    ["a wrong token", { authorization: "Bearer nope" }],
    ["a token of the right length", { authorization: `Bearer ${"x".repeat(TOKEN.length)}` }],
    ["a different scheme", { authorization: `Basic ${TOKEN}` }],
  ])("refuses %s with 401 and calls nothing", async (_label, headers) => {
    const fetchImpl = gateway();
    const res = await handleReasonRequest(post({ messages: MESSAGES }, headers), {
      env: ENV,
      fetchImpl,
    });
    expect(res.status).toBe(401);
    expect(fetchImpl).not.toHaveBeenCalled();
    expect(await res.text()).not.toContain(GATEWAY_KEY);
  });

  it("checks the token before it reads the body", async () => {
    const res = await handleReasonRequest(post("{not json", { authorization: "Bearer nope" }), {
      env: ENV,
      fetchImpl: gateway(),
    });
    expect(res.status).toBe(401);
  });

  it("is unavailable when the gateway key is missing", async () => {
    const res = await handleReasonRequest(post({ messages: MESSAGES }), {
      env: { INCIDENTGPT_REASONING_PROXY_TOKEN: TOKEN },
      fetchImpl: gateway(),
    });
    expect(res.status).toBe(503);
  });
});

describe("what is forwarded", () => {
  it("calls the gateway once with the project key, not the caller's token, and pins the default model", async () => {
    const fetchImpl = gateway();
    const res = await handleReasonRequest(post({ messages: MESSAGES }), { env: ENV, fetchImpl });
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(await res.json()).toEqual(OK);

    expect(fetchImpl).toHaveBeenCalledTimes(1);
    const [url, init] = fetchImpl.mock.calls[0]!;
    expect(String(url)).toBe("https://ai.gateway.lovable.dev/v1/chat/completions");
    const headers = new Headers(init!.headers);
    expect(headers.get("authorization")).toBe(`Bearer ${GATEWAY_KEY}`);
    expect(JSON.stringify([...headers])).not.toContain(TOKEN);
    const sent = JSON.parse(String(init!.body));
    expect(sent.model).toBe(DEFAULT_REASONING_MODEL);
    expect(sent.stream).toBe(false);
    expect(sent.messages).toEqual(MESSAGES);
  });

  it("forwards tools, tool_choice, max_tokens and temperature, and drops everything else", async () => {
    const fetchImpl = gateway();
    const tools = [{ type: "function", function: { name: "t", parameters: { type: "object" } } }];
    await handleReasonRequest(
      post({
        messages: MESSAGES,
        tools,
        tool_choice: "auto",
        max_tokens: 100,
        temperature: 0.2,
        stream: true,
        n: 5,
        user: "someone",
        logit_bias: { "1": 100 },
      }),
      { env: ENV, fetchImpl },
    );
    const sent = JSON.parse(String(fetchImpl.mock.calls[0]![1]!.body));
    expect(Object.keys(sent).sort()).toEqual(
      ["max_tokens", "messages", "model", "stream", "temperature", "tool_choice", "tools"].sort(),
    );
    expect(sent.stream).toBe(false);
    expect(sent.tools).toEqual(tools);
    expect(sent.max_tokens).toBe(100);
    expect(sent.temperature).toBe(0.2);
  });

  it("clamps max_tokens and temperature", async () => {
    const fetchImpl = gateway();
    await handleReasonRequest(post({ messages: MESSAGES, max_tokens: 999999, temperature: 5 }), {
      env: ENV,
      fetchImpl,
    });
    const sent = JSON.parse(String(fetchImpl.mock.calls[0]![1]!.body));
    expect(sent.max_tokens).toBe(MAX_TOKENS);
    expect(sent.temperature).toBe(1);
  });
});

describe("the model is limited to Gemini Flash", () => {
  it.each(["google/gemini-3.8-flash", "google/gemini-3.1-flash-lite"])(
    "accepts %s",
    async (model) => {
      const fetchImpl = gateway();
      const res = await handleReasonRequest(post({ model, messages: MESSAGES }), {
        env: ENV,
        fetchImpl,
      });
      expect(res.status).toBe(200);
      expect(JSON.parse(String(fetchImpl.mock.calls[0]![1]!.body)).model).toBe(model);
    },
  );

  it.each([
    "openai/gpt-6-astra",
    "google/gemini-3.8-pro",
    "anthropic/claude-opus-5",
    "google/gemini-flash/../pro",
    "",
  ])("refuses %j with 400 and calls nothing", async (model) => {
    const fetchImpl = gateway();
    const res = await handleReasonRequest(post({ model, messages: MESSAGES }), {
      env: ENV,
      fetchImpl,
    });
    expect(res.status).toBe(400);
    expect(fetchImpl).not.toHaveBeenCalled();
  });
});

describe("the request is validated", () => {
  it.each([
    ["not JSON", "{nope"],
    ["no messages", { messages: [] }],
    ["messages that are not an array", { messages: "hi" }],
    ["a message with an unknown role", { messages: [{ role: "admin", content: "x" }] }],
    [
      "too many messages",
      { messages: Array.from({ length: 81 }, () => ({ role: "user", content: "x" })) },
    ],
    [
      "too many tools",
      { messages: MESSAGES, tools: Array.from({ length: 17 }, () => ({ type: "function" })) },
    ],
  ])("returns 400 for %s", async (_label, body) => {
    const fetchImpl = gateway();
    const res = await handleReasonRequest(post(body), { env: ENV, fetchImpl });
    expect(res.status).toBe(400);
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it("returns 413 for a body over the limit", async () => {
    const fetchImpl = gateway();
    const big = { messages: [{ role: "user", content: "x".repeat(MAX_BODY_BYTES + 10) }] };
    const res = await handleReasonRequest(post(big), { env: ENV, fetchImpl });
    expect(res.status).toBe(413);
    expect(fetchImpl).not.toHaveBeenCalled();
  });
});

describe("gateway failures are reported plainly and never leak the key", () => {
  it.each([
    [402, 402],
    [429, 429],
    [400, 400],
    [404, 400],
    [500, 502],
    [503, 502],
  ])("maps a gateway %i to %i", async (upstream, ours) => {
    const res = await handleReasonRequest(post({ messages: MESSAGES }), {
      env: ENV,
      fetchImpl: gateway(upstream, { error: "out of credits" }),
    });
    expect(res.status).toBe(ours);
    const text = await res.text();
    expect(text).toContain("out of credits");
    expect(text).not.toContain(GATEWAY_KEY);
  });

  it("returns 502 when the gateway cannot be reached", async () => {
    const res = await handleReasonRequest(post({ messages: MESSAGES }), {
      env: ENV,
      fetchImpl: vi.fn(async () => {
        throw new Error(`connect failed with ${GATEWAY_KEY}`);
      }),
    });
    expect(res.status).toBe(502);
    expect(await res.text()).not.toContain(GATEWAY_KEY);
  });

  it("never logs the request body or either secret", async () => {
    const spies = (["log", "info", "warn", "error"] as const).map((m) =>
      vi.spyOn(console, m).mockImplementation(() => {}),
    );
    await handleReasonRequest(post({ messages: [{ role: "user", content: "SECRET-EVIDENCE" }] }), {
      env: ENV,
      fetchImpl: gateway(500, { error: "boom" }),
    });
    const logged = JSON.stringify(spies.flatMap((s) => s.mock.calls));
    expect(logged).not.toContain("SECRET-EVIDENCE");
    expect(logged).not.toContain(TOKEN);
    expect(logged).not.toContain(GATEWAY_KEY);
  });
});

describe("rate limit", () => {
  it("allows 60 requests a minute and then says when to retry", async () => {
    let now = 1_000_000;
    const deps = { env: ENV, fetchImpl: gateway(), now: () => now, limiter: createRateLimiter() };
    for (let i = 0; i < 60; i++) {
      const res = await handleReasonRequest(post({ messages: MESSAGES }), deps);
      expect(res.status).toBe(200);
    }
    const limited = await handleReasonRequest(post({ messages: MESSAGES }), deps);
    expect(limited.status).toBe(429);
    expect(Number(limited.headers.get("retry-after"))).toBeGreaterThan(0);
    now += 61_000;
    const later = await handleReasonRequest(post({ messages: MESSAGES }), deps);
    expect(later.status).toBe(200);
  });

  it("does not count requests that never reach the gateway", async () => {
    const now = 5_000_000;
    const deps = { env: ENV, fetchImpl: gateway(), now: () => now, limiter: createRateLimiter() };
    for (let i = 0; i < 50; i++) {
      await handleReasonRequest(
        post({ messages: MESSAGES }, { authorization: "Bearer nope" }),
        deps,
      );
      await handleReasonRequest(post({ messages: [] }), deps);
    }
    const res = await handleReasonRequest(post({ messages: MESSAGES }), deps);
    expect(res.status).toBe(200);
  });
});

describe("GET is an authenticated check of the setup", () => {
  const get = (headers: Record<string, string> = { authorization: `Bearer ${TOKEN}` }) =>
    new Request("https://app.test/api/reason", { method: "GET", headers });

  it("refuses without the token", async () => {
    const res = await handleReasonRequest(get({}), { env: ENV, fetchImpl: gateway() });
    expect(res.status).toBe(401);
  });

  it("reports the pinned model and which Gemini models the gateway lists", async () => {
    const fetchImpl = vi.fn(async () =>
      Response.json({
        data: [
          { id: "openai/gpt-6-astra" },
          { id: "google/gemini-3.8-flash" },
          { id: "google/gemini-3.1-flash-lite" },
        ],
      }),
    );
    const res = await handleReasonRequest(get(), { env: ENV, fetchImpl });
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.model).toBe(DEFAULT_REASONING_MODEL);
    expect(body.gateway_models).toEqual([
      "google/gemini-3.8-flash",
      "google/gemini-3.1-flash-lite",
    ]);
    expect(body.default_is_listed).toBe(true);
    expect(JSON.stringify(body)).not.toContain(GATEWAY_KEY);
  });

  it("says so, and still answers, when the gateway will not list its models", async () => {
    const res = await handleReasonRequest(get(), {
      env: ENV,
      fetchImpl: gateway(404, { error: "nope" }),
    });
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.gateway_models).toBeNull();
    expect(body.models_error).toBeTruthy();
  });

  it("rejects other methods", async () => {
    const res = await handleReasonRequest(
      new Request("https://app.test/api/reason", {
        method: "DELETE",
        headers: { authorization: `Bearer ${TOKEN}` },
      }),
      { env: ENV, fetchImpl: gateway() },
    );
    expect(res.status).toBe(405);
  });
});
