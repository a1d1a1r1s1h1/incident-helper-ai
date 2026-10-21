import { useEffect, useRef, useState } from "react";
import { Minus, Plus } from "lucide-react";
import { cn } from "@/lib/utils";
import type { GraphNode, GraphStatus, PipelineGraph } from "@/lib/incidentgpt/contracts";
import { wireIsLive } from "@/lib/incidentgpt/pipeline-graph";

/**
 * The investigation graph: every stage of the backend's incident pipeline as a node, joined by
 * wires, showing how far THIS incident got. It is the console's investigation workspace, drawn
 * from the same real data (see lib/incidentgpt/pipeline-graph.ts for what each node may say).
 *
 * A wire animates only where evidence really flowed: both ends reached. Animating a wire into a
 * stage that never ran would show data moving where none did. A shadow stage (the LLM run beside
 * the pipeline) has a dashed border, and its wire into the diagnosis never animates.
 */

const COLUMN = 260;
const ROW = 150;
const NODE_W = 206;
const NODE_H = 112;
const PAD = 44;
const LANE_BAND = 30;

const LANES: { label: string; column: number }[] = [
  { label: "Detect", column: 0 },
  { label: "Telemetry", column: 2 },
  { label: "Context", column: 3 },
  { label: "Correlate", column: 4 },
  { label: "Reason", column: 6 },
  { label: "Remediate", column: 9 },
];

const STATUS_STYLE: Record<GraphStatus, { card: string; chip: string; swatch: string }> = {
  complete: {
    card: "border-primary/60 bg-card shadow-glow",
    chip: "text-primary ring-primary/40",
    swatch: "border-primary bg-primary/30",
  },
  empty: {
    card: "border-border bg-card",
    chip: "text-muted-foreground ring-border",
    swatch: "border-muted-foreground",
  },
  pending: {
    card: "border-dashed border-border bg-card/60",
    chip: "text-info ring-info/40",
    swatch: "border-dashed border-info",
  },
  abstained: {
    card: "border-warning/60 bg-card",
    chip: "text-warning ring-warning/40",
    swatch: "border-warning bg-warning/30",
  },
  // A policy refusal and a person's rejection are guards doing their job: the same amber as an
  // abstention. A failed stage is the one that went wrong.
  denied: {
    card: "border-warning/60 bg-card",
    chip: "text-warning ring-warning/40",
    swatch: "border-warning bg-warning/30",
  },
  rejected: {
    card: "border-warning/60 bg-card",
    chip: "text-warning ring-warning/40",
    swatch: "border-warning bg-warning/30",
  },
  failed: {
    card: "border-destructive/60 bg-card",
    chip: "text-destructive ring-destructive/40",
    swatch: "border-destructive bg-destructive/30",
  },
  unavailable: {
    card: "border-dashed border-border bg-card/40 text-muted-foreground",
    chip: "text-muted-foreground ring-border",
    swatch: "border-dashed border-muted-foreground",
  },
};
const STATUSES = Object.keys(STATUS_STYLE) as GraphStatus[];

const ZOOMS = [0.5, 0.75, 1, 1.25];

const x = (node: GraphNode) => node.column * COLUMN + PAD;
const y = (node: GraphNode) => node.row * ROW + PAD + LANE_BAND;

export function PipelineGraphView({ graph }: { graph: PipelineGraph }) {
  const byId = new Map(graph.nodes.map((n) => [n.id, n]));
  const width = Math.max(...graph.nodes.map(x)) + NODE_W + PAD;
  const height = Math.max(...graph.nodes.map(y)) + NODE_H + PAD;

  const [zoom, setZoom] = useState(1);
  const zoomBy = (step: number) =>
    setZoom((z) => ZOOMS[Math.min(ZOOMS.length - 1, Math.max(0, ZOOMS.indexOf(z) + step))]!);

  // Open on the stage the incident reached, not on the empty top-left corner.
  const scroller = useRef<HTMLDivElement>(null);
  const current = graph.nodes.find((n) => n.current);
  useEffect(() => {
    const el = scroller.current;
    if (!el || !current || typeof el.scrollTo !== "function") return;
    el.scrollTo({
      left: Math.max(0, x(current) * zoom - el.clientWidth / 3),
      top: Math.max(0, (y(current) + NODE_H / 2) * zoom - el.clientHeight / 2),
      behavior: "auto",
    });
  }, [current, zoom]);

  const wires = graph.edges.flatMap((edge) => {
    const from = byId.get(edge.from);
    const to = byId.get(edge.to);
    if (!from || !to) return [];
    const x1 = x(from) + NODE_W;
    const y1 = y(from) + NODE_H / 2;
    const x2 = x(to);
    const y2 = y(to) + NODE_H / 2;
    const grip = Math.max(48, (x2 - x1) * 0.5);
    return [
      {
        key: `${edge.from}->${edge.to}`,
        live: wireIsLive(from, to),
        d: `M ${x1} ${y1} C ${x1 + grip} ${y1}, ${x2 - grip} ${y2}, ${x2} ${y2}`,
      },
    ];
  });

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <ul className="flex flex-wrap gap-x-4 gap-y-1 font-mono text-[10px] uppercase tracking-wider text-muted-foreground">
          {STATUSES.map((status) => (
            <li key={status} className="flex items-center gap-1.5">
              <span
                className={cn("size-2.5 rounded-sm border", STATUS_STYLE[status].swatch)}
                aria-hidden
              />
              {status}
            </li>
          ))}
        </ul>
        <div className="flex items-center gap-1 font-mono text-[10px] uppercase tracking-wider text-muted-foreground">
          <button
            type="button"
            aria-label="Zoom out"
            disabled={zoom === ZOOMS[0]}
            onClick={() => zoomBy(-1)}
            className="rounded border border-border p-1 hover:bg-accent disabled:opacity-40"
          >
            <Minus className="size-3" />
          </button>
          <span className="w-10 text-center tabular-nums" aria-live="polite">
            {Math.round(zoom * 100)}%
          </span>
          <button
            type="button"
            aria-label="Zoom in"
            disabled={zoom === ZOOMS[ZOOMS.length - 1]}
            onClick={() => zoomBy(1)}
            className="rounded border border-border p-1 hover:bg-accent disabled:opacity-40"
          >
            <Plus className="size-3" />
          </button>
        </div>
      </div>
      <div
        ref={scroller}
        role="region"
        aria-label="Investigation pipeline graph"
        tabIndex={0}
        className="max-h-[560px] overflow-auto rounded-md border border-border bg-background/60 focus-visible:outline-2 focus-visible:outline-ring"
      >
        <div
          className="relative"
          data-zoom={zoom}
          style={{ width: width * zoom, height: height * zoom }}
        >
          <div
            className="absolute left-0 top-0 origin-top-left"
            style={{ width, height, transform: `scale(${zoom})` }}
          >
            <svg className="absolute inset-0" width={width} height={height} aria-hidden>
              {wires.map((wire) => (
                <path
                  key={wire.key}
                  d={wire.d}
                  fill="none"
                  strokeWidth={wire.live ? 2 : 1.25}
                  data-live={wire.live || undefined}
                  className={wire.live ? "graph-wire-live stroke-primary" : "stroke-border"}
                />
              ))}
            </svg>
            {LANES.map((lane) => (
              <div
                key={lane.label}
                className="absolute font-mono text-[10px] uppercase tracking-[0.25em] text-muted-foreground"
                style={{ left: lane.column * COLUMN + PAD, top: 12 }}
              >
                {lane.label}
              </div>
            ))}
            <ol className="contents">
              {graph.nodes.map((node) => {
                const style = STATUS_STYLE[node.status];
                return (
                  <li
                    key={node.id}
                    data-node={node.id}
                    data-status={node.status}
                    data-shadow={node.shadow || undefined}
                    aria-current={node.current ? "step" : undefined}
                    className={cn(
                      "absolute overflow-hidden rounded-md border px-3 py-2",
                      style.card,
                      node.shadow && "border-dashed",
                      node.current && "ring-2 ring-primary",
                    )}
                    style={{ left: x(node), top: y(node), width: NODE_W, height: NODE_H }}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <h3 className="font-mono text-[11px] font-semibold uppercase leading-tight tracking-wider">
                        {node.title}
                      </h3>
                      <span
                        className={cn(
                          "shrink-0 rounded-sm px-1 py-0.5 font-mono text-[9px] uppercase tracking-wider ring-1",
                          style.chip,
                        )}
                      >
                        {node.status}
                      </span>
                    </div>
                    <ul className="mt-1.5 space-y-0.5 text-[11px] leading-snug text-muted-foreground">
                      {node.lines.map((line, index) => (
                        <li key={index} className="truncate" title={line}>
                          {line}
                        </li>
                      ))}
                    </ul>
                  </li>
                );
              })}
            </ol>
          </div>
        </div>
      </div>
    </div>
  );
}
