/**
 * The reasoning proxy behind `POST /api/reason` (backend repo, ADR-009).
 *
 * The IncidentGPT backend's shadow-reasoning worker and replay harness run on a laptop. The Lovable AI
 * gateway key belongs to this project and is only ever held by its server code, so the laptop cannot
 * call the gateway itself. It calls this route instead, with a shared bearer token, and this route
 * forwards an OpenAI chat-completions request to the gateway with the project's own key.
 *
 * It is deliberately narrow, because it is a public URL that spends Lovable AI credits:
 *  - the shared token is checked first, in constant time, before the body is read; with no token
 *    configured the route is simply unavailable (503), never open;
 *  - the model is pinned: Gemini Flash only (the default, or another Flash / Flash Lite id);
 *  - only `messages`, `tools`, `tool_choice`, `max_tokens` and `temperature` are forwarded, with sizes
 *    and counts bounded, and `stream` is forced off;
 *  - at most 60 requests a minute reach the gateway from one server instance (best effort: separate
 *    instances do not share the count, so the credit balance is the real limit);
 *  - neither the request body (it is incident evidence) nor either secret is ever logged or echoed.
 *
 * `GET` answers an authenticated setup check: the pinned model, and which Gemini models the gateway
 * says it has, so a wrong model id is found before a run, not during one.
 */

export const GATEWAY_BASE = "https://ai.gateway.lovable.dev/v1";
export const DEFAULT_REASONING_MODEL = "google/gemini-3.8-flash";
/** Gemini Flash and Flash Lite only. Anything else (a Pro model, another vendor) costs more or is not wanted. */
export const MODEL_PATTERN = /^google\/gemini-[a-z0-9.-]*flash[a-z0-9.-]*$/;
export const MAX_BODY_BYTES = 512 * 1024;
export const MAX_MESSAGES = 80;
export const MAX_TOOLS = 16;
export const MAX_TOKENS = 4096;
export const RATE_LIMIT_PER_MINUTE = 60;

const ROLES = new Set(["system", "user", "assistant", "tool"]);

export interface ProxyEnv {
  INCIDENTGPT_REASONING_PROXY_TOKEN?: string;
  LOVABLE_API_KEY?: string;
}

export interface RateLimiter {
  /** Seconds to wait if the request is over the limit, or 0 if it is admitted (and counted). */
  admit(nowMs: number): number;
}

export function createRateLimiter(perMinute = RATE_LIMIT_PER_MINUTE): RateLimiter {
  let hits: number[] = [];
  return {
    admit(nowMs) {
      hits = hits.filter((t) => t > nowMs - 60_000);
      if (hits.length >= perMinute)
        return Math.max(1, Math.ceil((hits[0]! + 60_000 - nowMs) / 1000));
      hits.push(nowMs);
      return 0;
    },
  };
}

const defaultLimiter = createRateLimiter();

export interface ProxyDeps {
  env: ProxyEnv;
  fetchImpl?: typeof fetch;
  now?: () => number;
  limiter?: RateLimiter;
}

const noStore = { "Cache-Control": "no-store" };
const json = (body: unknown, status = 200, extra: Record<string, string> = {}) =>
  Response.json(body, { status, headers: { ...noStore, ...extra } });

/** Equal-length comparison that does not stop at the first differing byte. */
function sameSecret(given: string, expected: string): boolean {
  const a = new TextEncoder().encode(given);
  const b = new TextEncoder().encode(expected);
  let diff = a.length ^ b.length;
  for (let i = 0; i < Math.max(a.length, b.length); i++) diff |= (a[i] ?? 0) ^ (b[i] ?? 0);
  return diff === 0;
}

function bearer(request: Request): string {
  const header = request.headers.get("authorization") ?? "";
  return header.startsWith("Bearer ") ? header.slice(7) : "";
}

function clamp(value: unknown, low: number, high: number, fallback: number): number {
  if (typeof value !== "number" || !Number.isFinite(value)) return fallback;
  return Math.min(high, Math.max(low, value));
}

export async function handleReasonRequest(request: Request, deps: ProxyDeps): Promise<Response> {
  const { env } = deps;
  const fetchImpl = deps.fetchImpl ?? fetch;
  const now = deps.now ?? Date.now;
  const limiter = deps.limiter ?? defaultLimiter;

  const secret = env.INCIDENTGPT_REASONING_PROXY_TOKEN?.trim();
  if (!secret) return json({ error: "The reasoning proxy is not configured" }, 503);
  if (!sameSecret(bearer(request), secret)) return json({ error: "Unauthorized" }, 401);

  const key = env.LOVABLE_API_KEY?.trim();
  if (!key) return json({ error: "AI is not configured" }, 503);

  if (request.method === "GET") return setupCheck(key, fetchImpl);
  if (request.method !== "POST")
    return json({ error: "Method not allowed" }, 405, { Allow: "GET, POST" });

  const declared = Number(request.headers.get("content-length") ?? 0);
  if (declared > MAX_BODY_BYTES) return json({ error: "Request too large" }, 413);
  const text = await request.text();
  if (new TextEncoder().encode(text).length > MAX_BODY_BYTES)
    return json({ error: "Request too large" }, 413);

  let body: Record<string, unknown>;
  try {
    const parsed: unknown = JSON.parse(text);
    if (parsed === null || typeof parsed !== "object" || Array.isArray(parsed))
      throw new Error("not an object");
    body = parsed as Record<string, unknown>;
  } catch {
    return json({ error: "The body must be a JSON object" }, 400);
  }

  const messages = body.messages;
  if (!Array.isArray(messages) || messages.length === 0 || messages.length > MAX_MESSAGES) {
    return json({ error: `messages must be a list of 1 to ${MAX_MESSAGES}` }, 400);
  }
  for (const message of messages) {
    const role = (message as { role?: unknown } | null)?.role;
    if (typeof role !== "string" || !ROLES.has(role))
      return json({ error: "A message has an unknown role" }, 400);
  }
  if (body.tools !== undefined && (!Array.isArray(body.tools) || body.tools.length > MAX_TOOLS)) {
    return json({ error: `tools must be a list of at most ${MAX_TOOLS}` }, 400);
  }

  const model = body.model === undefined ? DEFAULT_REASONING_MODEL : body.model;
  if (typeof model !== "string" || !MODEL_PATTERN.test(model)) {
    return json({ error: "Only Gemini Flash models are allowed" }, 400);
  }

  const forwarded: Record<string, unknown> = {
    model,
    messages,
    max_tokens: clamp(body.max_tokens, 1, MAX_TOKENS, MAX_TOKENS),
    temperature: clamp(body.temperature, 0, 1, 0),
    stream: false,
  };
  if (body.tools !== undefined) forwarded.tools = body.tools;
  if (body.tool_choice !== undefined) forwarded.tool_choice = body.tool_choice;

  const wait = limiter.admit(now());
  if (wait > 0) return json({ error: "Rate limit reached" }, 429, { "Retry-After": String(wait) });

  let upstream: Response;
  try {
    upstream = await fetchImpl(`${GATEWAY_BASE}/chat/completions`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${key}`,
        "Content-Type": "application/json",
        "X-Lovable-AIG-SDK": "fetch",
      },
      body: JSON.stringify(forwarded),
    });
  } catch {
    console.error("reasoning proxy: the gateway could not be reached");
    return json({ error: "The AI gateway could not be reached" }, 502);
  }

  if (upstream.ok) {
    return new Response(await upstream.text(), {
      status: 200,
      headers: { "Content-Type": "application/json", ...noStore },
    });
  }

  // Say what the gateway said (out of credits, rate limited, a model that does not exist), bounded and
  // without the key. Only the status is logged.
  const detail = (await upstream.text().catch(() => "")).slice(0, 300);
  console.error(`reasoning proxy: the gateway answered ${upstream.status}`);
  const status =
    upstream.status === 402 || upstream.status === 429
      ? upstream.status
      : upstream.status < 500
        ? 400
        : 502;
  const retry = upstream.headers.get("retry-after");
  return json(
    { error: "The AI gateway refused the request", gateway_status: upstream.status, detail },
    status,
    retry ? { "Retry-After": retry } : {},
  );
}

async function setupCheck(key: string, fetchImpl: typeof fetch): Promise<Response> {
  let gatewayModels: string[] | null = null;
  let modelsError: string | null = null;
  try {
    const res = await fetchImpl(`${GATEWAY_BASE}/models`, {
      headers: { Authorization: `Bearer ${key}` },
    });
    if (!res.ok) {
      modelsError = `the gateway answered ${res.status} to the model list`;
    } else {
      const data = (await res.json()) as { data?: { id?: unknown }[] };
      gatewayModels = (data.data ?? [])
        .map((entry) => entry.id)
        .filter((id): id is string => typeof id === "string" && MODEL_PATTERN.test(id));
    }
  } catch {
    modelsError = "the gateway's model list could not be read";
  }
  return json({
    ok: true,
    model: DEFAULT_REASONING_MODEL,
    allowed_models: MODEL_PATTERN.source,
    gateway_models: gatewayModels,
    default_is_listed:
      gatewayModels === null ? null : gatewayModels.includes(DEFAULT_REASONING_MODEL),
    models_error: modelsError,
  });
}
