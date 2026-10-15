import { embedTexts } from "./embed";

export type LogRecord = {
  ts: string;
  namespace: string | null;
  pod: string | null;
  container: string | null;
  level: string;
  message: string;
};

const LEVEL_RE: [RegExp, string][] = [
  [/\b(fatal|panic|crit(ical)?|emerg)\b/i, "fatal"],
  [/\b(error|err|exception|oomkilled|crashloopbackoff|traceback|failed)\b/i, "error"],
  [/\b(warn(ing)?|timeout|retry(ing)?|backoff|refused|unhealthy)\b/i, "warn"],
  [/\bdebug\b/i, "debug"],
];

function normLevel(raw: unknown, message: string): string {
  const s = typeof raw === "string" ? raw.toLowerCase() : "";
  if (s) {
    if (/fatal|panic|crit|emerg/.test(s)) return "fatal";
    if (/err/.test(s)) return "error";
    if (/warn/.test(s)) return "warn";
    if (/debug|trace/.test(s)) return "debug";
    if (/info|notice/.test(s)) return "info";
  }
  for (const [re, lvl] of LEVEL_RE) if (re.test(message)) return lvl;
  return "info";
}

function str(v: unknown): string | null {
  return typeof v === "string" && v.length > 0 ? v : null;
}

function toTs(v: unknown): string {
  if (typeof v === "number") {
    const ms = v > 1e12 ? v : v * 1000;
    return new Date(ms).toISOString();
  }
  if (typeof v === "string") {
    const d = new Date(v);
    if (!isNaN(d.getTime())) return d.toISOString();
  }
  return new Date().toISOString();
}

/** Accepts Fluent Bit / Vector / Fluentd / plain JSON shapes. */
export function normalizeRecords(body: unknown): LogRecord[] {
  const arr: unknown[] = Array.isArray(body)
    ? body
    : body && typeof body === "object" && Array.isArray((body as { logs?: unknown[] }).logs)
      ? (body as { logs: unknown[] }).logs
      : body
        ? [body]
        : [];
  const out: LogRecord[] = [];
  for (const raw of arr) {
    if (!raw || typeof raw !== "object") continue;
    const r = raw as Record<string, unknown>;
    const k = (r.kubernetes ?? r.k8s ?? {}) as Record<string, unknown>;
    const message = String(r.log ?? r.message ?? r.msg ?? r.MESSAGE ?? "").trim();
    if (!message) continue;
    out.push({
      ts: toTs(r.date ?? r.timestamp ?? r.time ?? r["@timestamp"] ?? r.ts),
      namespace: str(k.namespace_name) ?? str(k.namespace) ?? str(r.namespace),
      pod: str(k.pod_name) ?? str(k.pod) ?? str(r.pod),
      container: str(k.container_name) ?? str(k.container) ?? str(r.container),
      level: normLevel(r.level ?? r.severity ?? r.lvl, message),
      message: message.slice(0, 8000),
    });
  }
  return out;
}

type AdminClient = typeof import("@/integrations/supabase/client.server").supabaseAdmin;

/** Inserts logs; warn/error/fatal lines get embeddings for semantic search. */
export async function insertLogs(
  admin: AdminClient,
  cluster: { id: string; user_id: string },
  records: LogRecord[],
) {
  const important = records
    .map((r, i) => ({ r, i }))
    .filter(({ r }) => r.level !== "info" && r.level !== "debug")
    .slice(0, 500);
  const vectors = await embedTexts(
    important.map(({ r }) => `[${r.level}] ${r.namespace ?? ""}/${r.pod ?? ""}: ${r.message}`),
  );
  const embByIndex = new Map<number, number[]>();
  important.forEach(({ i }, j) => { const v = vectors[j]; if (v) embByIndex.set(i, v); });

  const rows = records.map((r, i) => ({
    cluster_id: cluster.id,
    user_id: cluster.user_id,
    ts: r.ts,
    namespace: r.namespace,
    pod: r.pod,
    container: r.container,
    level: r.level,
    message: r.message,
    embedding: embByIndex.has(i) ? JSON.stringify(embByIndex.get(i)) : null,
  }));
  for (let i = 0; i < rows.length; i += 500) {
    const { error } = await admin.from("log_entries").insert(rows.slice(i, i + 500));
    if (error) throw new Error(`Failed to store logs: ${error.message}`);
  }
  return { inserted: rows.length, embedded: important.length };
}
