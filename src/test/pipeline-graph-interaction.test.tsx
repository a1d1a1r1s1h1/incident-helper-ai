import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PipelineGraphView } from "@/components/monitoring/pipeline-graph";
import type { GraphNode, PipelineGraph } from "@/lib/incidentgpt/contracts";

// The cursor behaviour of the investigation graph: drag to move around, Ctrl + wheel to zoom toward
// the pointer, double-click to fit, hover to light a stage's wires, click for the stage's full text.
// It is presentation only: none of it may add or remove a wire, a stage, or a way to act on one.

const node = (
  id: string,
  title: string,
  column: number,
  status: GraphNode["status"],
  lines: string[],
  extra: Partial<GraphNode> = {},
): GraphNode => ({
  id,
  title,
  group: "detect",
  column,
  row: 0,
  status,
  lines,
  current: false,
  ...extra,
});

const LONG_LINE = "a long sentence the card has to cut off but the detail panel shows whole";

const graph: PipelineGraph = {
  nodes: [
    node("alert", "Alert Trigger", 0, "complete", ["DemoHighMemory firing"]),
    node("scope", "Incident Scope", 1, "complete", ["pod payment-abc", "node worker-1"]),
    node("metrics", "Metrics", 2, "complete", ["12 series sampled"]),
    node("correlation", "Correlation Engine", 3, "complete", ["3 hypotheses ranked"]),
    node(
      "diagnosis",
      "Diagnosis Output",
      4,
      "complete",
      ["rules only - no LLM involved", "score 0.6941", LONG_LINE],
      { current: true },
    ),
    node("execute", "Execute", 5, "pending", ["waiting for an approved plan"]),
  ],
  edges: [
    { from: "alert", to: "scope" },
    { from: "scope", to: "metrics" },
    { from: "scope", to: "correlation" },
    { from: "metrics", to: "correlation" },
    { from: "correlation", to: "diagnosis" },
    { from: "diagnosis", to: "execute" },
  ],
};

// The canvas is 6 columns wide: 5 * 260 + 44 for the last node, + 206 node width + 44 padding.
const GRAPH_WIDTH = 5 * 260 + 44 + 206 + 44;
// One row: 44 padding + 30 lane band + 112 node + 44 padding.
const GRAPH_HEIGHT = 44 + 30 + 112 + 44;
// A fit is limited by the canvas width and by its tallest possible height (560), never its height now.
const FIT = Math.round(Math.min(600 / GRAPH_WIDTH, 560 / GRAPH_HEIGHT) * 100) / 100;

const region = () => screen.getByRole("region", { name: "Investigation pipeline graph" });
const zoom = () => Number(region().querySelector("[data-zoom]")!.getAttribute("data-zoom"));
const stage = (id: string) => region().querySelector<HTMLElement>(`[data-node="${id}"]`)!;
const details = () => screen.queryByRole("region", { name: "Stage details" });
const stageButton = (n: number) => screen.getByRole("button", { name: `Stage ${n} details` });

/** jsdom does no layout: give the scroller a size and scroll offsets it can move. */
function giveLayout(el: HTMLElement, size = { width: 600, height: 400 }, at = { left: 0, top: 0 }) {
  let left = at.left;
  let top = at.top;
  Object.defineProperty(el, "clientWidth", { configurable: true, value: size.width });
  Object.defineProperty(el, "clientHeight", { configurable: true, value: size.height });
  Object.defineProperty(el, "scrollLeft", {
    configurable: true,
    get: () => left,
    set: (value: number) => {
      left = value;
    },
  });
  Object.defineProperty(el, "scrollTop", {
    configurable: true,
    get: () => top,
    set: (value: number) => {
      top = value;
    },
  });
}

function drag(from: HTMLElement, by: { x: number; y: number }, start = { x: 300, y: 200 }) {
  fireEvent.mouseDown(from, { button: 0, clientX: start.x, clientY: start.y });
  fireEvent.mouseMove(window, { clientX: start.x + by.x, clientY: start.y + by.y });
  fireEvent.mouseUp(window, { clientX: start.x + by.x, clientY: start.y + by.y });
}

describe("the investigation graph, moved with the cursor", () => {
  let scrollTo: ReturnType<typeof vi.fn>;
  beforeEach(() => {
    scrollTo = vi.fn();
    Object.defineProperty(HTMLElement.prototype, "scrollTo", {
      configurable: true,
      writable: true,
      value: scrollTo,
    });
  });
  afterEach(() => {
    cleanup();
    Reflect.deleteProperty(HTMLElement.prototype, "scrollTo");
  });

  describe("dragging", () => {
    it("moves the view the opposite way the cursor goes, like holding the canvas", () => {
      render(<PipelineGraphView graph={graph} />);
      giveLayout(region(), undefined, { left: 200, top: 50 });
      drag(region(), { x: -60, y: 20 });
      expect(region().scrollLeft).toBe(260);
      expect(region().scrollTop).toBe(30);
    });

    it("keeps following the cursor when it leaves the canvas, and stops on release", () => {
      render(<PipelineGraphView graph={graph} />);
      giveLayout(region(), undefined, { left: 100, top: 0 });
      fireEvent.mouseDown(region(), { button: 0, clientX: 300, clientY: 200 });
      fireEvent.mouseMove(window, { clientX: 250, clientY: 200 });
      expect(region().scrollLeft).toBe(150);
      fireEvent.mouseMove(window, { clientX: -4000, clientY: 200 });
      expect(region().scrollLeft).toBe(4400); // the browser clamps it; the view followed anyway
      fireEvent.mouseUp(window, { clientX: -4000, clientY: 200 });
      fireEvent.mouseMove(window, { clientX: 10, clientY: 10 });
      expect(region().scrollLeft).toBe(4400); // released: further movement does nothing
    });

    it("ignores other mouse buttons and tiny jitters", () => {
      render(<PipelineGraphView graph={graph} />);
      giveLayout(region(), undefined, { left: 100, top: 100 });
      fireEvent.mouseDown(region(), { button: 2, clientX: 300, clientY: 200 });
      fireEvent.mouseMove(window, { clientX: 200, clientY: 200 });
      fireEvent.mouseUp(window);
      expect(region().scrollLeft).toBe(100);
      drag(region(), { x: 2, y: -1 });
      expect(region().scrollLeft).toBe(100);
      expect(region().scrollTop).toBe(100);
    });

    it("does not select a stage when the drag started on it", () => {
      render(<PipelineGraphView graph={graph} />);
      giveLayout(region());
      const button = stageButton(5);
      drag(button, { x: -80, y: 0 });
      fireEvent.click(button);
      expect(details()).toBeNull();
      // ...and the click after that is a real one again.
      fireEvent.click(button);
      expect(details()).not.toBeNull();
    });
  });

  describe("zooming", () => {
    it("zooms with Ctrl + wheel, keeping the point under the cursor where it is", () => {
      render(<PipelineGraphView graph={graph} />);
      giveLayout(region());
      const notPrevented = fireEvent.wheel(region(), {
        ctrlKey: true,
        deltaY: -100,
        clientX: 200,
        clientY: 100,
      });
      expect(notPrevented).toBe(false); // the page must not zoom as well
      expect(zoom()).toBeGreaterThan(1);
      // The canvas point that was at (200, 100) is still at (200, 100) on screen.
      expect(region().scrollLeft).toBeCloseTo(200 * zoom() - 200, 0);
      expect(region().scrollTop).toBeCloseTo(100 * zoom() - 100, 0);
    });

    it("zooms out with Ctrl + wheel and stops at the limits", () => {
      render(<PipelineGraphView graph={graph} />);
      giveLayout(region());
      for (let i = 0; i < 40; i++) fireEvent.wheel(region(), { ctrlKey: true, deltaY: 100 });
      expect(zoom()).toBe(0.2);
      for (let i = 0; i < 80; i++) fireEvent.wheel(region(), { ctrlKey: true, deltaY: -100 });
      expect(zoom()).toBe(1.5);
    });

    it("also answers Cmd + wheel, for a Mac", () => {
      render(<PipelineGraphView graph={graph} />);
      giveLayout(region());
      fireEvent.wheel(region(), { metaKey: true, deltaY: -100 });
      expect(zoom()).toBeGreaterThan(1);
    });

    it("leaves the plain wheel alone, so the page still scrolls past the graph", () => {
      render(<PipelineGraphView graph={graph} />);
      giveLayout(region());
      const notPrevented = fireEvent.wheel(region(), { deltaY: 100 });
      expect(notPrevented).toBe(true);
      expect(zoom()).toBe(1);
    });

    it("fits the whole graph on a double-click of the empty canvas, and the Fit button does too", () => {
      render(<PipelineGraphView graph={graph} />);
      giveLayout(region(), { width: 600, height: 400 }, { left: 300, top: 40 });
      fireEvent.doubleClick(region());
      expect(zoom()).toBe(FIT);
      expect(region().scrollLeft).toBe(0);
      expect(region().scrollTop).toBe(0);
      expect(region().querySelectorAll("[data-node]")).toHaveLength(6);

      fireEvent.click(screen.getByRole("button", { name: "Zoom in" }));
      expect(zoom()).not.toBe(FIT);
      fireEvent.click(screen.getByRole("button", { name: "Fit graph to view" }));
      expect(zoom()).toBe(FIT);
    });

    it("does not fit when a stage is double-clicked", () => {
      render(<PipelineGraphView graph={graph} />);
      giveLayout(region());
      fireEvent.doubleClick(stage("diagnosis"));
      expect(zoom()).toBe(1);
    });

    it("steps the buttons through the same levels, down to the new minimum", () => {
      render(<PipelineGraphView graph={graph} />);
      giveLayout(region());
      const out = () => screen.getByRole("button", { name: "Zoom out" });
      fireEvent.click(out());
      expect(zoom()).toBe(0.75);
      fireEvent.click(out());
      expect(zoom()).toBe(0.5);
      fireEvent.click(out());
      expect(zoom()).toBe(0.3);
      expect(out().hasAttribute("disabled")).toBe(false);
      fireEvent.click(out());
      expect(zoom()).toBe(0.2);
      expect(out().hasAttribute("disabled")).toBe(true);
      // From a level in between (after a wheel zoom) a button goes to the next level.
      fireEvent.wheel(region(), { ctrlKey: true, deltaY: -100 });
      const between = zoom();
      expect(between).toBeGreaterThan(0.2);
      fireEvent.click(screen.getByRole("button", { name: "Zoom in" }));
      expect([0.3, 0.5, 0.75, 1, 1.25, 1.5]).toContain(zoom());
      expect(zoom()).toBeGreaterThan(between);
    });

    it("fits by the canvas's tallest height, so it can zoom in from a zoomed-out view", () => {
      // The canvas is only as tall as its content, so it is short while zoomed out. A fit that
      // measured that would never come back up: it must use the tallest the canvas can be.
      render(<PipelineGraphView graph={graph} />);
      giveLayout(region(), { width: GRAPH_WIDTH, height: 90 });
      fireEvent.click(screen.getByRole("button", { name: "Zoom out" }));
      fireEvent.click(screen.getByRole("button", { name: "Zoom out" }));
      fireEvent.click(screen.getByRole("button", { name: "Zoom out" }));
      expect(zoom()).toBe(0.3);
      fireEvent.click(screen.getByRole("button", { name: "Fit graph to view" }));
      expect(zoom()).toBe(1); // fits the full width at its natural size; never enlarged past it
    });

    it("answers + and - on the focused graph, and 0 fits it", () => {
      render(<PipelineGraphView graph={graph} />);
      giveLayout(region());
      fireEvent.keyDown(region(), { key: "+" });
      expect(zoom()).toBe(1.25);
      fireEvent.keyDown(region(), { key: "-" });
      fireEvent.keyDown(region(), { key: "-" });
      expect(zoom()).toBe(0.75);
      fireEvent.keyDown(region(), { key: "0" });
      expect(zoom()).toBe(FIT);
    });
  });

  describe("where the view opens, and staying put", () => {
    it("opens on the stage the incident reached, once", () => {
      const { rerender } = render(<PipelineGraphView graph={graph} />);
      expect(scrollTo).toHaveBeenCalledTimes(1);
      // A refresh brings a new but identical graph object: the view must not jump back.
      rerender(<PipelineGraphView graph={structuredClone(graph)} />);
      expect(scrollTo).toHaveBeenCalledTimes(1);
    });

    it("does not pull the view back to a stage once the person has moved it", () => {
      const { rerender } = render(<PipelineGraphView graph={graph} />);
      giveLayout(region());
      drag(region(), { x: -50, y: 0 });
      const advanced = graph.nodes.map((n) => ({ ...n, current: n.id === "execute" }));
      rerender(<PipelineGraphView graph={{ ...graph, nodes: advanced }} />);
      expect(scrollTo).toHaveBeenCalledTimes(1);
    });
  });

  describe("hovering a stage", () => {
    it("lights its wires and neighbours and dims the rest, then clears", () => {
      render(<PipelineGraphView graph={graph} />);
      fireEvent.mouseEnter(stage("diagnosis"));
      const dimmed = Array.from(region().querySelectorAll("[data-node][data-dimmed]")).map((n) =>
        n.getAttribute("data-node"),
      );
      expect(dimmed.sort()).toEqual(["alert", "metrics", "scope"]);
      expect(region().querySelectorAll("svg path[data-highlighted]")).toHaveLength(2);

      fireEvent.mouseLeave(stage("diagnosis"));
      expect(region().querySelectorAll("[data-dimmed]")).toHaveLength(0);
      expect(region().querySelectorAll("svg path[data-highlighted]")).toHaveLength(0);
    });

    it("never adds, removes or un-animates a wire", () => {
      render(<PipelineGraphView graph={graph} />);
      const wires = () => region().querySelectorAll("svg path").length;
      const live = () => region().querySelectorAll("svg path[data-live]").length;
      const [before, liveBefore] = [wires(), live()];
      expect(before).toBe(6);
      fireEvent.mouseEnter(stage("scope"));
      expect([wires(), live()]).toEqual([before, liveBefore]);
    });

    it("lights the same things when a stage takes keyboard focus", () => {
      render(<PipelineGraphView graph={graph} />);
      const button = stageButton(5);
      fireEvent.focus(button);
      expect(stage("alert").hasAttribute("data-dimmed")).toBe(true);
      fireEvent.blur(button);
      expect(stage("alert").hasAttribute("data-dimmed")).toBe(false);
    });
  });

  describe("selecting a stage", () => {
    it("shows the stage's full text, what feeds it and what it feeds", () => {
      render(<PipelineGraphView graph={graph} />);
      fireEvent.click(stageButton(5));
      const panel = details()!;
      expect(within(panel).getByRole("heading", { name: "Diagnosis Output" })).toBeTruthy();
      expect(within(panel).getByText(LONG_LINE)).toBeTruthy();
      expect(within(panel).getByText(/Fed by/).textContent).toContain("Correlation Engine");
      expect(within(panel).getByText(/Feeds/).textContent).toContain("Execute");
      expect(stageButton(5).getAttribute("aria-pressed")).toBe("true");
      expect(stage("diagnosis").hasAttribute("data-selected")).toBe(true);
    });

    it("says when a stage's answer was not used as the diagnosis", () => {
      const shadowed: PipelineGraph = {
        ...graph,
        nodes: graph.nodes.map((n) => (n.id === "metrics" ? { ...n, notUsed: true } : n)),
      };
      render(<PipelineGraphView graph={shadowed} />);
      fireEvent.click(stageButton(3));
      expect(within(details()!).getByText(/was not used as the diagnosis/)).toBeTruthy();
    });

    it("keeps the selection lit, and lets a hover take over while the pointer is on another stage", () => {
      render(<PipelineGraphView graph={graph} />);
      fireEvent.click(stageButton(5));
      expect(stage("alert").hasAttribute("data-dimmed")).toBe(true);
      fireEvent.mouseEnter(stage("alert"));
      expect(stage("alert").hasAttribute("data-dimmed")).toBe(false);
      expect(stage("execute").hasAttribute("data-dimmed")).toBe(true);
      fireEvent.mouseLeave(stage("alert"));
      expect(stage("alert").hasAttribute("data-dimmed")).toBe(true);
    });

    it("closes with Escape, the Close button, a second click on the stage, or a click on empty canvas", () => {
      render(<PipelineGraphView graph={graph} />);

      fireEvent.click(stageButton(5));
      fireEvent.keyDown(region(), { key: "Escape" });
      expect(details()).toBeNull();

      fireEvent.click(stageButton(5));
      fireEvent.click(screen.getByRole("button", { name: "Close stage details" }));
      expect(details()).toBeNull();

      fireEvent.click(stageButton(5));
      fireEvent.click(stageButton(5));
      expect(details()).toBeNull();

      fireEvent.click(stageButton(5));
      fireEvent.click(region());
      expect(details()).toBeNull();
    });

    it("switches to another stage, with only one lit as selected", () => {
      render(<PipelineGraphView graph={graph} />);
      fireEvent.click(stageButton(2));
      expect(within(details()!).getByRole("heading", { name: "Incident Scope" })).toBeTruthy();
      fireEvent.click(stageButton(4));
      expect(within(details()!).getByRole("heading", { name: "Correlation Engine" })).toBeTruthy();
      expect(region().querySelectorAll("[data-node][data-selected]")).toHaveLength(1);
    });
  });

  describe("what it must not become", () => {
    it("offers nothing to approve, reject or execute, even for the stage called Execute", () => {
      render(<PipelineGraphView graph={graph} />);
      expect(screen.queryByRole("button", { name: /approve|reject|execute/i })).toBeNull();
      fireEvent.click(stageButton(6));
      expect(within(details()!).getByRole("heading", { name: "Execute" })).toBeTruthy();
      expect(screen.queryByRole("button", { name: /approve|reject|execute/i })).toBeNull();
    });

    it("still names every stage once, with the same text as before", () => {
      render(<PipelineGraphView graph={graph} />);
      expect(region().querySelectorAll("[data-node]")).toHaveLength(6);
      expect(within(stage("diagnosis")).getByText("score 0.6941")).toBeTruthy();
      expect(stage("diagnosis").getAttribute("aria-current")).toBe("step");
      for (const n of graph.nodes) {
        expect(within(stage(n.id)).getByRole("heading", { name: n.title })).toBeTruthy();
      }
    });

    it("says nothing a stage's own data did not say", () => {
      render(<PipelineGraphView graph={graph} />);
      expect(document.body.textContent).not.toMatch(/resolved|mitigated|demo data/i);
      fireEvent.click(stageButton(1));
      expect(document.body.textContent).not.toMatch(/resolved|mitigated|demo data/i);
    });
  });
});
