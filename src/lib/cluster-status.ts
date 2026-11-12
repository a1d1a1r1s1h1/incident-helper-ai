export type ClusterStatus =
  | { kind: "connected"; label: string }
  | { kind: "waiting"; label: string }
  | { kind: "none"; label: string };

export const CONNECTED_WINDOW_MS = 5 * 60 * 1000;

export function formatAgo(ms: number): string {
  const s = Math.max(0, Math.floor(ms / 1000));
  if (s < 60) return `${s}s ago`;
  const m = Math.floor(s / 60);
  if (m < 60) return `${m}m ago`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h}h ago`;
  return `${Math.floor(h / 24)}d ago`;
}

export function clusterStatus(lastLog: string | Date | null | undefined, now: number = Date.now()): ClusterStatus {
  if (!lastLog) return { kind: "none", label: "Not connected" };
  const age = now - new Date(lastLog).getTime();
  const ago = formatAgo(age);
  return age < CONNECTED_WINDOW_MS
    ? { kind: "connected", label: `Connected · last log ${ago}` }
    : { kind: "waiting", label: `Waiting for logs · last log ${ago}` };
}
