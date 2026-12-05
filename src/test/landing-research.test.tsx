import { cleanup, render, screen, within } from "@testing-library/react";
import type { ComponentType, ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

class ImmediateIntersectionObserver {
  private callback: IntersectionObserverCallback;

  constructor(callback: IntersectionObserverCallback) {
    this.callback = callback;
  }

  observe(target: Element) {
    queueMicrotask(() =>
      this.callback(
        [{ isIntersecting: true, target } as IntersectionObserverEntry],
        this as unknown as IntersectionObserver,
      ),
    );
  }

  unobserve() {}
  disconnect() {}
}

globalThis.IntersectionObserver =
  ImmediateIntersectionObserver as unknown as typeof IntersectionObserver;

vi.mock("@tanstack/react-router", () => ({
  createFileRoute: () => (options: unknown) => ({ options }),
  Link: ({ children, to }: { children?: ReactNode; to: string }) => <a href={to}>{children}</a>,
}));

async function renderLanding() {
  const module = await import("@/routes/index");
  const Page = (module.Route as unknown as { options: { component: ComponentType } }).options
    .component;
  const result = render(<Page />);
  await screen.findByRole("heading", { level: 2, name: "Engineered. Tested. Evaluated." });
  const section = result.container.querySelector("section#research");
  if (!(section instanceof HTMLElement)) throw new Error("Research section not found");
  return { ...result, section };
}

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("the public research evaluation", () => {
  it("renders the research heading and distinct development and held-out chips", async () => {
    const { section } = await renderLanding();
    expect(
      within(section).getByRole("heading", { level: 2, name: "Engineered. Tested. Evaluated." }),
    ).toBeInTheDocument();
    expect(
      within(section).getByText("DEVELOPMENT SET · NOT HELD-OUT PERFORMANCE"),
    ).toBeInTheDocument();
    expect(
      within(section).getByText("HELD-OUT LIVE CAMPAIGN · PRE-REGISTERED"),
    ).toBeInTheDocument();
  });

  it("reports every development-set row with its supplied count", async () => {
    const { section } = await renderLanding();
    for (const label of [
      "LLM alone: 17.0 percent, 8 of 47, 95 percent interval 8.9 to 30.1",
      "Rules + LLM: 72.3 percent, 34 of 47, 95 percent interval 58.2 to 83.1",
      "Rules only: 83.0 percent, 39 of 47, 95 percent interval 69.9 to 91.1",
    ]) {
      expect(within(section).getByRole("group", { name: label })).toBeInTheDocument();
    }
    expect(within(section).getByText("17.0%")).toBeInTheDocument();
    expect(within(section).getByText("72.3%")).toBeInTheDocument();
    expect(within(section).getByText("83.0%")).toBeInTheDocument();
  });

  it("keeps all four held-out campaign counts", async () => {
    const { section } = await renderLanding();
    const counts = within(section).getByTestId("held-out-counts");
    for (const [value, label] of [
      ["72", "planned slots"],
      ["71", "counted trials"],
      ["111", "attempts recorded"],
      ["40", "excluded"],
    ]) {
      expect(within(counts).getByText(value!)).toBeInTheDocument();
      expect(within(counts).getByText(label!)).toBeInTheDocument();
    }
  });

  it("reports the three held-out result rows without inventing zero percentages", async () => {
    const { section } = await renderLanding();
    const table = within(section).getByRole("table", {
      name: "Held-out results, 71 counted trials",
    });
    expect(
      within(table).getByRole("row", { name: /Known faults \(49 trials\)/ }),
    ).toHaveTextContent("48 of 49");
    expect(
      within(table).getByRole("row", { name: /Negative controls \(14 trials\)/ }),
    ).toHaveTextContent("3 of 14");
    const unknownRows = within(table).getAllByRole("row", {
      name: /Unknown fault, a DNS partition \(8 trials\)/,
    });
    expect(unknownRows).toHaveLength(1);
    expect(unknownRows[0]).toHaveTextContent("0 of 8");
    const resultCells = within(table).getAllByRole("cell");
    expect(resultCells).toHaveLength(6);
    expect(resultCells.map((cell) => cell.getAttribute("data-label"))).toEqual([
      "Full pipeline",
      "Rules engine alone",
      "Full pipeline",
      "Rules engine alone",
      "Full pipeline",
      "Rules engine alone",
    ]);
  });

  it("states the AI comparison exactly and lists all six limitations", async () => {
    const { section } = await renderLanding();
    expect(
      within(section).getByText(
        /The AI layer did not improve accuracy over the rules engine on this set\./,
      ),
    ).toBeInTheDocument();
    expect(within(section).getByText(/Synthetic faults on one host\./)).toBeInTheDocument();
    expect(within(section).getByText(/Small numbers\./)).toBeInTheDocument();
    expect(within(section).getByText(/One slot short\./)).toBeInTheDocument();
    expect(within(section).getByText(/No ablation\./)).toBeInTheDocument();
    expect(within(section).getByText(/One unknown fault\./)).toBeInTheDocument();
    expect(within(section).getByText(/Disclosed apparatus issues\./)).toBeInTheDocument();
  });

  it("reports 71 counted trials and never claims all 72 trials executed", async () => {
    const { container, section } = await renderLanding();
    expect(within(section).getByText("71 counted trials", { exact: false })).toBeInTheDocument();
    expect(container.textContent).toContain("71");
    expect(container.textContent).not.toContain("72 trials executed");
  });

  it("uses none of the prohibited evaluation claims anywhere on the page", async () => {
    const { container } = await renderLanding();
    expect(container.textContent).not.toMatch(/resolved|success rate|production accuracy/i);
  });
});
