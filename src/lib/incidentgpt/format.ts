/** Small, pure display helpers for the IncidentGPT views. */

/** "2026-10-15T19:41:59.208326Z" -> "2026-10-15 19:41 UTC". Anything unparseable is shown as-is. */
export function formatUtc(iso: string): string {
  const match = /^(\d{4}-\d{2}-\d{2})T(\d{2}:\d{2})/.exec(iso);
  return match ? `${match[1]} ${match[2]} UTC` : iso;
}

/** "latency_degradation" -> "Latency degradation". */
export function humanize(snake: string): string {
  const spaced = snake.replace(/_/g, " ").trim();
  return spaced ? spaced.charAt(0).toUpperCase() + spaced.slice(1) : spaced;
}

/** A score as the console shows it: two decimals. */
export function formatScore(score: number): string {
  return score.toFixed(2);
}

/** A feature value for a table cell: numbers rounded, null as a dash, objects as compact JSON. */
export function formatValue(value: unknown): string {
  if (value === null || value === undefined) return "—";
  if (typeof value === "number") return Number.isInteger(value) ? String(value) : value.toFixed(3);
  if (typeof value === "string" || typeof value === "boolean") return String(value);
  return JSON.stringify(value);
}
