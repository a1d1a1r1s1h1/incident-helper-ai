import {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type MouseEvent,
} from "react";
import { Maximize2, Minus, Plus, X } from "lucide-react";
import { cn } from "@/lib/utils";
import type { GraphNode, GraphStatus, PipelineGraph } from "@/lib/incidentgpt/contracts";
import { wireIsLive } from "@/lib/incidentgpt/pipeline-graph";

/**
 * The investigation graph: every stage of the backend's incident pipeline as a node, joined by
 * wires, showing how far THIS incident got. It is the console's investigation workspace, drawn
 * from the same real data (see lib/incidentgpt/pipeline-graph.ts for what each node may say).
 *
 * A wire animates only where evidence really flowed: both ends reached. Animating a wire into a
 * stage that never ran would show data moving where none did. A stage whose answer was not used as
 * the diagnosis has a dashed border, and its wire into the diagnosis never animates.
 *
 * The cursor moves it around: drag the canvas to pan, Ctrl (or Cmd) + wheel or a trackpad pinch
 * to zoom toward the pointer, double-click the empty canvas to fit the whole graph, hover a stage
 * to light its wires, click one for its full text. This is presentation only: it never adds or
 * removes a wire or a stage, never changes which wires animate, and offers nothing to act on a
 * stage. The plain wheel is left alone so the page still scrolls past the graph.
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

/**
 * The levels the +/- buttons and keys step through; the wheel and pinch can land between them. The
 * lowest is what it takes to see the whole graph (about 14 columns) on a laptop-width canvas.
 */
const ZOOMS = [0.2, 0.3, 0.5, 0.75, 1, 1.25, 1.5];
const MIN_ZOOM = ZOOMS[0]!;
const MAX_ZOOM = ZOOMS[ZOOMS.length - 1]!;
/** Ctrl + one wheel notch (deltaY 100) zooms by about 22%; a pinch sends many small deltas. */
const WHEEL_SENSITIVITY = 0.002;
/** A press that moves less than this many pixels is a click, not the start of a drag. */
const DRAG_THRESHOLD = 4;
/** The canvas's `max-h-[560px]` below: Tailwind needs that class written out, so keep the two equal. */
const CANVAS_MAX_HEIGHT = 560;

const clampZoom = (zoom: number) => Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, zoom));

/** The next level above (direction 1) or below (-1) the current zoom, which may be between levels. */
function nextLevel(zoom: number, direction: 1 | -1) {
  const EPSILON = 0.001;
  return direction > 0
    ? (ZOOMS.find((level) => level > zoom + EPSILON) ?? MAX_ZOOM)
    : ([...ZOOMS].reverse().find((level) => level < zoom - EPSILON) ?? MIN_ZOOM);
}

const x = (node: GraphNode) => node.column * COLUMN + PAD;
const y = (node: GraphNode) => node.row * ROW + PAD + LANE_BAND;

/** The canvas point that must stay under the pointer (cx, cy) at screen offset (px, py). */
interface Anchor {
  cx: number;
  cy: number;
  px: number;
  py: number;
}

export function PipelineGraphView({ graph }: { graph: PipelineGraph }) {
  const byId = new Map(graph.nodes.map((n) => [n.id, n]));
  const width = Math.max(...graph.nodes.map(x)) + NODE_W + PAD;
  const height = Math.max(...graph.nodes.map(y)) + NODE_H + PAD;
  const uid = useId();

  const [zoom, setZoom] = useState(1);
  const [panning, setPanning] = useState(false);
  const [hovered, setHovered] = useState<string | null>(null);
  const [selected, setSelected] = useState<string | null>(null);

  const scroller = useRef<HTMLDivElement>(null);
  // The zoom the event handlers see (they outlive a render), and the point a zoom keeps in place.
  const zoomRef = useRef(1);
  const anchor = useRef<Anchor | null>(null);
  // Set once the person has moved the view themselves: from then on a refresh never moves it back.
  const touched = useRef(false);
  const stopPan = useRef<((notify: boolean) => void) | null>(null);
  const suppressClick = useRef(false);

  const placeAnchor = (el: HTMLElement, at: Anchor, level: number) => {
    el.scrollLeft = at.cx * level - at.px;
    el.scrollTop = at.cy * level - at.py;
  };

  /** Zoom to `next` around a screen point (the pointer), or the middle of the view without one. */
  const zoomTo = useCallback((next: number, clientX?: number, clientY?: number) => {
    const el = scroller.current;
    const level = clampZoom(next);
    if (!el || level === zoomRef.current) return;
    touched.current = true;
    const rect = el.getBoundingClientRect();
    const px = clientX === undefined ? el.clientWidth / 2 : clientX - rect.left;
    const py = clientY === undefined ? el.clientHeight / 2 : clientY - rect.top;
    anchor.current = {
      cx: (el.scrollLeft + px) / zoomRef.current,
      cy: (el.scrollTop + py) / zoomRef.current,
      px,
      py,
    };
    zoomRef.current = level;
    setZoom(level);
  }, []);

  /**
   * Show the whole graph, from its top-left corner. Never enlarges it past its natural size. It fits
   * the canvas's tallest possible height, not its height right now: the canvas is only as tall as its
   * content, so it shrinks as you zoom out, and measuring that would stop a fit from ever zooming in.
   */
  const fit = useCallback(() => {
    const el = scroller.current;
    if (!el || !el.clientWidth) return;
    touched.current = true;
    const level = clampZoom(Math.min(1, el.clientWidth / width, CANVAS_MAX_HEIGHT / height));
    const corner = { cx: 0, cy: 0, px: 0, py: 0 };
    if (level === zoomRef.current) {
      placeAnchor(el, corner, level);
      return;
    }
    anchor.current = corner;
    zoomRef.current = level;
    setZoom(level);
  }, [width, height]);

  // The canvas has just been resized to the new zoom: put the kept point back under the pointer.
  useLayoutEffect(() => {
    const el = scroller.current;
    const at = anchor.current;
    anchor.current = null;
    if (el && at) placeAnchor(el, at, zoom);
  }, [zoom]);

  // Open on the stage the incident reached, not on the empty top-left corner. Only when that stage
  // changes, and never once the person has moved the view: a data refresh builds a new graph object
  // every time, and re-centring on each one would snatch the view back while they look around.
  const current = graph.nodes.find((n) => n.current);
  const currentX = current ? x(current) : null;
  const currentY = current ? y(current) + NODE_H / 2 : null;
  useEffect(() => {
    const el = scroller.current;
    if (!el || currentX === null || currentY === null) return;
    if (touched.current || typeof el.scrollTo !== "function") return;
    el.scrollTo({
      left: Math.max(0, currentX * zoomRef.current - el.clientWidth / 3),
      top: Math.max(0, currentY * zoomRef.current - el.clientHeight / 2),
      behavior: "auto",
    });
  }, [currentX, currentY]);

  // Ctrl/Cmd + wheel (and a trackpad pinch, which arrives as Ctrl + wheel) zooms toward the pointer.
  // A native listener, because React's wheel handler is passive and cannot stop the page zooming.
  useEffect(() => {
    const el = scroller.current;
    if (!el) return;
    const onWheel = (event: WheelEvent) => {
      if (!event.ctrlKey && !event.metaKey) return;
      event.preventDefault();
      const delta = event.deltaMode === 1 ? event.deltaY * 33 : event.deltaY;
      zoomTo(zoomRef.current * Math.exp(-delta * WHEEL_SENSITIVITY), event.clientX, event.clientY);
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, [zoomTo]);

  // Dragging the canvas moves the view the way the hand goes, like holding paper. The move and the
  // release are listened for on the window so the drag survives the pointer leaving the canvas.
  const startPan = (event: MouseEvent<HTMLDivElement>) => {
    const el = scroller.current;
    if (!el || event.button !== 0) return;
    // A press on the scrollbar is the scrollbar's, not a drag of the canvas.
    const { offsetX, offsetY } = event.nativeEvent;
    if (event.target === el && (offsetX > el.clientWidth || offsetY > el.clientHeight)) return;
    stopPan.current?.(false);
    const origin = { x: event.clientX, y: event.clientY, left: el.scrollLeft, top: el.scrollTop };
    let moved = false;
    const move = (e: globalThis.MouseEvent) => {
      const dx = e.clientX - origin.x;
      const dy = e.clientY - origin.y;
      if (!moved) {
        if (Math.hypot(dx, dy) < DRAG_THRESHOLD) return;
        moved = true;
        touched.current = true;
        setPanning(true);
      }
      el.scrollLeft = origin.left - dx;
      el.scrollTop = origin.top - dy;
    };
    const finish = (notify: boolean) => {
      window.removeEventListener("mousemove", move);
      window.removeEventListener("mouseup", release);
      stopPan.current = null;
      if (!notify) return;
      setPanning(false);
      if (moved) {
        // The click that follows the release belongs to the drag, not to whatever is under it.
        suppressClick.current = true;
        window.setTimeout(() => (suppressClick.current = false), 0);
      }
    };
    const release = () => finish(true);
    stopPan.current = finish;
    window.addEventListener("mousemove", move);
    window.addEventListener("mouseup", release);
  };
  useEffect(() => () => stopPan.current?.(false), []);

  const select = (id: string) => {
    touched.current = true;
    setSelected((now) => (now === id ? null : id));
  };

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    if (event.key === "+" || event.key === "=") zoomTo(nextLevel(zoomRef.current, 1));
    else if (event.key === "-" || event.key === "_") zoomTo(nextLevel(zoomRef.current, -1));
    else if (event.key === "0") fit();
  };

  // What is lit: the stage under the pointer (or holding keyboard focus), else the selected one,
  // with the stages it is wired to. Everything else is dimmed. Nothing here changes a wire's data.
  const focusId = hovered ?? selected;
  const lit = focusId
    ? new Set([
        focusId,
        ...graph.edges.flatMap((e) =>
          e.from === focusId ? [e.to] : e.to === focusId ? [e.from] : [],
        ),
      ])
    : null;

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
        highlighted: focusId !== null && (edge.from === focusId || edge.to === focusId),
        d: `M ${x1} ${y1} C ${x1 + grip} ${y1}, ${x2 - grip} ${y2}, ${x2} ${y2}`,
      },
    ];
  });

  const selectedNode = selected ? byId.get(selected) : undefined;
  const titles = (ids: string[]) => ids.flatMap((id) => byId.get(id)?.title ?? []);
  const fedBy = selectedNode
    ? titles(graph.edges.filter((e) => e.to === selectedNode.id).map((e) => e.from))
    : [];
  const feeds = selectedNode
    ? titles(graph.edges.filter((e) => e.from === selectedNode.id).map((e) => e.to))
    : [];

  return (
    <div
      className="space-y-3"
      onKeyDown={(event) => {
        if (event.key === "Escape") setSelected(null);
      }}
    >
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
            disabled={zoom <= MIN_ZOOM}
            onClick={() => zoomTo(nextLevel(zoomRef.current, -1))}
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
            disabled={zoom >= MAX_ZOOM}
            onClick={() => zoomTo(nextLevel(zoomRef.current, 1))}
            className="rounded border border-border p-1 hover:bg-accent disabled:opacity-40"
          >
            <Plus className="size-3" />
          </button>
          <button
            type="button"
            aria-label="Fit graph to view"
            onClick={fit}
            className="rounded border border-border p-1 hover:bg-accent"
          >
            <Maximize2 className="size-3" />
          </button>
        </div>
      </div>
      <div
        ref={scroller}
        role="region"
        aria-label="Investigation pipeline graph"
        tabIndex={0}
        onMouseDown={startPan}
        onClickCapture={(event) => {
          if (!suppressClick.current) return;
          suppressClick.current = false;
          event.stopPropagation();
          event.preventDefault();
        }}
        onClick={(event) => {
          if (!(event.target as HTMLElement).closest("[data-node]")) setSelected(null);
        }}
        onDoubleClick={(event) => {
          if (!(event.target as HTMLElement).closest("[data-node]")) fit();
        }}
        onKeyDown={onKeyDown}
        className={cn(
          "max-h-[560px] select-none overflow-auto rounded-md border border-border bg-background/60 focus-visible:outline-2 focus-visible:outline-ring",
          panning ? "cursor-grabbing" : "cursor-grab",
        )}
      >
        <div
          className="relative"
          data-zoom={Number(zoom.toFixed(2))}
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
                  strokeWidth={wire.highlighted ? (wire.live ? 3 : 2.5) : wire.live ? 2 : 1.25}
                  data-live={wire.live || undefined}
                  data-highlighted={wire.highlighted || undefined}
                  className={cn(
                    "transition-opacity motion-reduce:transition-none",
                    wire.live
                      ? "graph-wire-live stroke-primary"
                      : wire.highlighted
                        ? "stroke-primary"
                        : "stroke-border",
                    focusId !== null && !wire.highlighted && "opacity-30",
                  )}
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
              {graph.nodes.map((node, index) => {
                const style = STATUS_STYLE[node.status];
                const dimmed = lit !== null && !lit.has(node.id);
                const titleId = `${uid}-${node.id}`;
                return (
                  <li
                    key={node.id}
                    data-node={node.id}
                    data-status={node.status}
                    data-not-used={node.notUsed || undefined}
                    data-dimmed={dimmed || undefined}
                    data-selected={selected === node.id || undefined}
                    aria-current={node.current ? "step" : undefined}
                    onMouseEnter={() => setHovered(node.id)}
                    onMouseLeave={() => setHovered(null)}
                    className={cn(
                      "absolute overflow-hidden rounded-md border px-3 py-2 transition-opacity motion-reduce:transition-none",
                      style.card,
                      node.notUsed && "border-dashed",
                      node.current && "ring-2 ring-primary",
                      selected === node.id && "ring-2 ring-ring",
                      dimmed && "opacity-40",
                    )}
                    style={{ left: x(node), top: y(node), width: NODE_W, height: NODE_H }}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <h3
                        id={titleId}
                        className="font-mono text-[11px] font-semibold uppercase leading-tight tracking-wider"
                      >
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
                      {node.lines.map((line, lineIndex) => (
                        <li key={lineIndex} className="truncate">
                          {line}
                        </li>
                      ))}
                    </ul>
                    {/* The whole card is the control, named by position: its title is its description. */}
                    <button
                      type="button"
                      aria-label={`Stage ${index + 1} details`}
                      aria-describedby={titleId}
                      aria-pressed={selected === node.id}
                      onClick={() => select(node.id)}
                      onFocus={() => setHovered(node.id)}
                      onBlur={() => setHovered(null)}
                      className={cn(
                        "absolute inset-0 rounded-md focus-visible:outline-2 focus-visible:outline-ring",
                        panning ? "cursor-grabbing" : "cursor-pointer",
                      )}
                    />
                  </li>
                );
              })}
            </ol>
          </div>
        </div>
      </div>
      {selectedNode ? (
        <section aria-label="Stage details" className="rounded-md border border-border bg-card p-3">
          <div className="flex items-start justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="font-mono text-xs font-semibold uppercase tracking-wider">
                {selectedNode.title}
              </h3>
              <span
                className={cn(
                  "rounded-sm px-1 py-0.5 font-mono text-[9px] uppercase tracking-wider ring-1",
                  STATUS_STYLE[selectedNode.status].chip,
                )}
              >
                {selectedNode.status}
              </span>
              {selectedNode.current && (
                <span className="font-mono text-[10px] uppercase tracking-wider text-primary">
                  furthest stage reached
                </span>
              )}
            </div>
            <button
              type="button"
              aria-label="Close stage details"
              onClick={() => setSelected(null)}
              className="rounded border border-border p-1 hover:bg-accent"
            >
              <X className="size-3" />
            </button>
          </div>
          <ul className="mt-2 space-y-1 text-xs">
            {selectedNode.lines.map((line, lineIndex) => (
              <li key={lineIndex} className="break-words">
                {line}
              </li>
            ))}
          </ul>
          {selectedNode.notUsed && (
            <p className="mt-2 text-xs text-muted-foreground">
              The AI's answer was not used as the diagnosis: nothing downstream takes its output.
            </p>
          )}
          {fedBy.length > 0 && (
            <p className="mt-2 text-xs text-muted-foreground">Fed by: {fedBy.join(", ")}</p>
          )}
          {feeds.length > 0 && (
            <p className="mt-1 text-xs text-muted-foreground">Feeds: {feeds.join(", ")}</p>
          )}
        </section>
      ) : (
        <p className="text-[11px] text-muted-foreground">
          Drag to move around · Ctrl + scroll to zoom · double-click to fit · click a stage for its
          details
        </p>
      )}
    </div>
  );
}
