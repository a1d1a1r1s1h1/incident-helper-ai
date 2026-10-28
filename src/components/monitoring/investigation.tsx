import {
  CheckCircle2,
  Circle,
  Loader2,
  Lock,
  ShieldAlert,
  ShieldCheck,
  XCircle,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import type {
  Evidence,
  Hypothesis,
  PipelineStage,
  RemediationProposal,
  TimelineEvent,
  TopologyGraph,
} from "@/lib/incidentgpt/contracts";
import { clock } from "./primitives";

export function PipelineStepper({ stages }: { stages: PipelineStage[] }) {
  return (
    <ol className="grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-7">
      {stages.map((s, i) => {
        const Icon =
          s.status === "done"
            ? CheckCircle2
            : s.status === "running"
              ? Loader2
              : s.status === "failed"
                ? XCircle
                : Circle;
        return (
          <li
            key={s.id}
            className={cn(
              "rounded-md border px-3 py-2",
              s.status === "running" && "border-primary/60 bg-primary/5",
              s.status === "failed" && "border-destructive/60",
            )}
          >
            <div className="flex items-center gap-2 text-xs">
              <Icon
                className={cn(
                  "size-3.5",
                  s.status === "done" && "text-success",
                  s.status === "running" && "animate-spin text-primary",
                  s.status === "failed" && "text-destructive",
                  s.status === "pending" && "text-muted-foreground",
                )}
              />
              <span className="font-mono text-muted-foreground">{i + 1}</span>
              <span className="font-medium">{s.label}</span>
            </div>
            <div className="mt-1 font-mono text-[10px] text-muted-foreground">
              {s.durationMs != null
                ? `${s.durationMs} ms`
                : s.status === "done"
                  ? "reached"
                  : s.status}
            </div>
          </li>
        );
      })}
    </ol>
  );
}

const dot = { info: "bg-info", warn: "bg-warning", error: "bg-destructive" } as const;
export function Timeline({ events }: { events: TimelineEvent[] }) {
  return (
    <ol className="relative space-y-4 border-l pl-5">
      {events.map((e) => (
        <li key={e.id} className="relative">
          <span
            className={cn(
              "absolute -left-[25px] top-1.5 size-2.5 rounded-full ring-4 ring-card",
              dot[e.severity ?? "info"],
            )}
          />
          <div className="flex flex-wrap items-baseline gap-x-2">
            <span className="font-mono text-xs text-muted-foreground">{clock(e.at)}</span>
            <span className="font-mono text-[10px] uppercase tracking-wider text-muted-foreground">
              {e.kind.replace("_", " ")}
            </span>
          </div>
          <div className="text-sm">{e.title}</div>
          {e.detail && <div className="text-xs text-muted-foreground">{e.detail}</div>}
        </li>
      ))}
    </ol>
  );
}

export function EvidenceList({ items, highlight }: { items: Evidence[]; highlight?: string[] }) {
  return (
    <ul className="divide-y rounded-md border font-mono text-xs">
      {items.map((e) => (
        <li
          key={e.id}
          className={cn(
            "grid gap-1 px-3 py-2 sm:grid-cols-[60px_80px_180px_1fr]",
            highlight?.includes(e.id) && "bg-primary/5",
          )}
        >
          <span className="text-muted-foreground">{e.at ? clock(e.at) : "—"}</span>
          <span className="uppercase text-info">{e.source.replace("_", " ")}</span>
          <span className="truncate text-muted-foreground" title={e.resource ?? undefined}>
            {e.resource ?? "no sources"}
          </span>
          <span className="break-words">{e.excerpt}</span>
        </li>
      ))}
    </ul>
  );
}

export function HypothesisCard({
  h,
  rank,
  evidence,
}: {
  h: Hypothesis;
  rank: number;
  evidence: Evidence[];
}) {
  // A weighted-sum score from the rules, shown as a score: it is not a calibrated probability.
  const pct = Math.round(Math.min(1, Math.max(0, h.score)) * 100);
  return (
    <div className={cn("rounded-md border p-3", rank === 1 && "border-primary/50")}>
      <div className="flex items-start justify-between gap-3">
        <div className="text-sm font-medium">
          <span className="mr-2 font-mono text-muted-foreground">#{rank}</span>
          {h.title}
        </div>
        <span
          className="font-mono text-sm tabular-nums"
          title="Weighted-sum score (0-1), not a probability"
        >
          {h.score.toFixed(2)}
        </span>
      </div>
      <div className="mt-2 h-1 overflow-hidden rounded-full bg-muted">
        <div className="h-full bg-primary" style={{ width: `${pct}%` }} />
      </div>
      <div className="mt-2 flex flex-wrap items-center gap-2 text-[11px] text-muted-foreground">
        <span className="rounded bg-muted px-1.5 py-0.5 font-mono uppercase">{h.origin}</span>
        {h.evidenceIds.map((id) => (
          <span key={id} className="font-mono text-primary">
            [{id}]
          </span>
        ))}
      </div>
      {h.explanation && <p className="mt-2 text-xs text-muted-foreground">{h.explanation}</p>}
      {evidence.length === 0 && (
        <p className="mt-2 text-xs text-muted-foreground">No supporting evidence attached.</p>
      )}
    </div>
  );
}

const nodeStroke = {
  healthy: "var(--success)",
  degraded: "var(--warning)",
  down: "var(--destructive)",
  unknown: "var(--muted-foreground)",
};
export function TopologyMap({ graph }: { graph: TopologyGraph }) {
  // Simple layered layout: depth by BFS from nodes without incoming edges.
  const depth: Record<string, number> = {};
  const roots = graph.nodes.filter((n) => !graph.edges.some((e) => e.to === n.id));
  const q = roots.map((r) => r.id);
  roots.forEach((r) => (depth[r.id] = 0));
  while (q.length) {
    const id = q.shift()!;
    for (const e of graph.edges.filter((x) => x.from === id)) {
      if (depth[e.to] == null) {
        depth[e.to] = (depth[id] ?? 0) + 1;
        q.push(e.to);
      }
    }
  }
  const layers: string[][] = [];
  graph.nodes.forEach((n) => {
    const d = depth[n.id] ?? 0;
    (layers[d] ??= []).push(n.id);
  });
  const W = 720,
    H = 260,
    colW = W / layers.length;
  const pos: Record<string, { x: number; y: number }> = {};
  const P = (id: string) => pos[id] ?? { x: 0, y: 0 };
  layers.forEach((ids, d) =>
    ids.forEach(
      (id, i) => (pos[id] = { x: colW * d + colW / 2, y: (H / (ids.length + 1)) * (i + 1) }),
    ),
  );
  return (
    <svg
      viewBox={`0 0 ${W} ${H}`}
      className="h-auto w-full"
      role="img"
      aria-label="Service dependency topology"
    >
      {graph.edges.map((e) => (
        <line
          key={e.from + e.to}
          x1={P(e.from).x}
          y1={P(e.from).y}
          x2={P(e.to).x}
          y2={P(e.to).y}
          stroke={e.degraded ? "var(--destructive)" : "var(--border)"}
          strokeWidth={e.degraded ? 1.75 : 1.25}
          strokeDasharray={e.degraded ? "5 4" : undefined}
        />
      ))}
      {graph.nodes.map((n) => (
        <g key={n.id} transform={`translate(${P(n.id).x - 62},${P(n.id).y - 15})`}>
          <title>{`${n.label}: ${n.health}`}</title>
          <rect
            width={124}
            height={30}
            rx={6}
            fill="var(--card)"
            stroke={nodeStroke[n.health]}
            strokeWidth={1.5}
          />
          <circle cx={12} cy={15} r={3.5} fill={nodeStroke[n.health]} />
          <text
            x={22}
            y={19}
            fontSize={11}
            fill="var(--foreground)"
            fontFamily="var(--app-font-mono)"
          >
            {n.label.slice(0, 16)}
          </text>
        </g>
      ))}
    </svg>
  );
}

export function RemediationCard({ r }: { r: RemediationProposal }) {
  const steps = [
    ["Approval", r.approval],
    ["Execution", r.execution],
    ["Verification", r.verification],
  ] as const;
  return (
    <div className="rounded-md border p-3">
      <div className="flex items-start justify-between gap-2">
        <div>
          <div className="font-mono text-xs uppercase tracking-wider text-primary">
            {r.action.replace("_", " ")}
          </div>
          <div className="mt-0.5 text-sm font-medium">{r.target}</div>
        </div>
        {r.policy.allowed ? (
          <span className="inline-flex items-center gap-1 text-xs text-success">
            <ShieldCheck className="size-3.5" />
            Policy allows
          </span>
        ) : (
          <span className="inline-flex items-center gap-1 text-xs text-destructive">
            <ShieldAlert className="size-3.5" />
            Policy blocks
          </span>
        )}
      </div>
      <p className="mt-2 text-xs text-muted-foreground">{r.rationale}</p>
      <ul className="mt-2 space-y-0.5 text-xs text-muted-foreground">
        {r.policy.reasons.map((x) => (
          <li key={x}>· {x}</li>
        ))}
        <li>· Blast radius: {r.policy.blastRadius}</li>
      </ul>
      <pre className="mt-2 overflow-x-auto rounded bg-background p-2 font-mono text-[11px]">
        {r.command}
      </pre>
      <div className="mt-3 grid grid-cols-3 gap-2 text-[11px]">
        {steps.map(([k, v]) => (
          <div key={k} className="rounded bg-muted px-2 py-1">
            <div className="text-muted-foreground">{k}</div>
            <div className="font-mono capitalize">{v.replace("_", " ")}</div>
          </div>
        ))}
      </div>
      <div className="mt-3 flex items-center gap-2">
        <Button size="sm" disabled title="Awaiting secure backend approval API">
          Approve
        </Button>
        <Button size="sm" variant="outline" disabled title="Awaiting secure backend approval API">
          Reject
        </Button>
        <span className="inline-flex items-center gap-1 text-[11px] text-muted-foreground">
          <Lock className="size-3" />
          Disabled until backend approval is connected
        </span>
      </div>
    </div>
  );
}
