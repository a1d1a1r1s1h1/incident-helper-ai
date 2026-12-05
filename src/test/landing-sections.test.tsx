import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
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
  await screen.findByRole("heading", { name: "How an incident moves through IncidentGPT" });
  await screen.findByRole("heading", { name: "See a real investigation" });
  return result;
}

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("the landing platform sections", () => {
  it("renders the platform, workflow and architecture anchors with their headings", async () => {
    const { container } = await renderLanding();
    const sections = [
      ["platform", "One workflow from telemetry to a human-approved action"],
      ["workflow", "How an incident moves through IncidentGPT"],
      ["architecture", "Architecture at a glance"],
    ] as const;

    for (const [id, heading] of sections) {
      const section = container.querySelector(`section#${id}`);
      expect(section).toBeInTheDocument();
      expect(
        within(section as HTMLElement).getByRole("heading", { level: 2, name: heading }),
      ).toBeInTheDocument();
    }
  });

  it("renders the four platform capabilities", async () => {
    await renderLanding();
    for (const title of [
      "Real-time observability",
      "Intelligent telemetry correlation",
      "Evidence-grounded AI diagnosis",
      "Controlled remediation",
    ]) {
      expect(screen.getByRole("heading", { level: 3, name: title })).toBeInTheDocument();
    }
  });

  it("lists eight workflow nodes in order and shows the selected stage detail", async () => {
    const { container } = await renderLanding();
    const buttons = Array.from(container.querySelectorAll<HTMLElement>("[data-workflow-node]"));
    const titles = [
      "Detect",
      "Build Context",
      "Correlate",
      "Diagnose",
      "Recommend",
      "Approve",
      "Remediate",
      "Verify",
    ];
    expect(buttons).toHaveLength(8);
    titles.forEach((title, index) =>
      expect(within(buttons[index]!).getByText(title)).toBeInTheDocument(),
    );

    expect(
      screen.getByText("Explanatory illustration of the pipeline stages. Not live data."),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Approve Human decision/ }));
    expect(
      screen.getByText(
        "The plan must pass a fail-closed policy check, and then a person approves or rejects it. Nothing is applied on its own.",
      ),
    ).toBeInTheDocument();
    expect(screen.getByText("An approval decision")).toBeInTheDocument();
  });

  it("selects the third investigation tab and its real diagnosis capture", async () => {
    await renderLanding();
    const tabs = screen.getAllByRole("tab");
    expect(tabs).toHaveLength(4);
    fireEvent.click(tabs[2]!);
    expect(tabs[2]).toHaveAttribute("aria-selected", "true");
    expect(
      await screen.findByAltText(
        "Investigation graph: hypotheses and retrieved runbook passages feed language model reasoning, then a diagnosis and a remediation plan",
      ),
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        "Real captures from the IncidentGPT console on a test cluster. The faults were injected on purpose.",
      ),
    ).toBeInTheDocument();
  });

  it("still has no cluster or chat links", async () => {
    const { container } = await renderLanding();
    const hrefs = Array.from(container.querySelectorAll("a")).map((link) =>
      link.getAttribute("href"),
    );
    expect(hrefs.some((href) => href?.startsWith("/clusters") || href?.startsWith("/chat"))).toBe(
      false,
    );
  });
});
