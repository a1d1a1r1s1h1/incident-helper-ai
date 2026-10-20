/**
 * DEMO telemetry for previewing the dashboard and infrastructure design: cluster / node /
 * resource / network / topology data that the IncidentGPT backend does not provide.
 *
 * Deterministic (no randomness). Imported only by fixtures.ts, so it is shown only in
 * explicit fixture mode (VITE_INCIDENTGPT_FIXTURES=true or ?fixtures=1, see data-mode.tsx)
 * and is labelled "DEMO DATA" on every screen. Never shown as live, never a fallback.
 */
import type { SeriesPoint, TelemetrySnapshot } from "./contracts";

const BASE = Date.parse("2026-10-15T19:00:00Z");
const NODES = ["node-a", "node-b", "node-c"];
const ts = (i: number) => new Date(BASE + i * 5 * 60_000).toISOString();
const wave = (i: number, phase: number, amp: number, base: number) =>
  Math.round((base + amp * Math.sin(i / 3 + phase)) * 10) / 10;

function resource(base: number, spikeNode: number): TelemetrySnapshot["cpu"] {
  const cluster: SeriesPoint[] = [];
  const byNode: SeriesPoint[] = [];
  for (let i = 0; i < 24; i++) {
    const row: SeriesPoint = { t: ts(i) };
    NODES.forEach((n, k) => {
      row[n] = Math.min(98, wave(i, k, 8, base + k * 6) + (k === spikeNode && i > 17 ? (i - 17) * 6 : 0));
    });
    byNode.push(row);
    cluster.push({ t: ts(i), cluster: Math.round((NODES.reduce((s, n) => s + Number(row[n]), 0) / 3) * 10) / 10 });
  }
  return { cluster, byNode, nodes: NODES, pressure: spikeNode >= 0 ? [NODES[spikeNode] ?? ""] : [] };
}

export const DEMO_TELEMETRY: TelemetrySnapshot = {
  asOf: ts(23),
  namespace: "demo",
  clusters: [{ name: "kind-demo", available: true }],
  cpu: resource(42, -1),
  memory: resource(55, 1),
  network: {
    points: Array.from({ length: 24 }, (_, i) => ({
      t: ts(i),
      rx: wave(i, 0, 4, 12),
      tx: wave(i, 1, 3, 8),
      errors: i > 18 ? (i - 18) * 0.4 : 0.1,
    })),
  },
  kube: {
    pods: { running: 38, pending: 2, failed: 1, restarting: 3 },
    nodes: { ready: 3, notReady: 0 },
    deployments: { available: 11, degraded: 1 },
    services: { healthy: 9, unhealthy: 1 },
  },
  topology: {
    nodes: [
      { id: "c", kind: "cluster", name: "kind-demo", status: "degraded" },
      { id: "n-a", kind: "node", name: "node-a", status: "healthy" },
      { id: "n-b", kind: "node", name: "node-b", status: "degraded" },
      { id: "n-c", kind: "node", name: "node-c", status: "healthy" },
      { id: "s-pay", kind: "service", name: "payment", status: "critical" },
      { id: "s-chk", kind: "service", name: "checkout", status: "healthy" },
      { id: "s-cart", kind: "service", name: "cart", status: "healthy" },
    ],
    edges: [
      { from: "c", to: "n-a" },
      { from: "c", to: "n-b" },
      { from: "c", to: "n-c" },
      { from: "n-b", to: "s-pay" },
      { from: "n-a", to: "s-chk" },
      { from: "n-c", to: "s-cart" },
    ],
  },
};
