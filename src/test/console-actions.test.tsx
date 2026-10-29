import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { ConsoleActions, consoleStep, consoleUrl } from "@/components/monitoring/console-actions";
import type { RemediationStageView } from "@/lib/incidentgpt/contracts";

// Approve and Reject on an incident page open THAT incident in the backend console, where the decision is
// made. They are links, not buttons: nothing here approves or runs anything (the backend's read-only
// API and gateway have no write path), and the guard that no button is named approve/reject/execute stands.

afterEach(() => cleanup());

const ID = "3e401e84-1903-4ba5-b7a7-ce024f58a654";

const stages = (
  plan: RemediationStageView["status"],
  policy: RemediationStageView["status"],
  approval: RemediationStageView["status"],
  execution: RemediationStageView["status"],
  verification: RemediationStageView["status"],
): RemediationStageView[] =>
  [
    ["Plan", plan],
    ["Policy check", policy],
    ["Human approval", approval],
    ["Execution", execution],
    ["Verification", verification],
  ].map(([label, status]) => ({
    label: label!,
    status: status as RemediationStageView["status"],
    lines: [],
  }));

const AWAITING_DECISION = stages("complete", "complete", "pending", "pending", "pending");
const AWAITING_VERIFY = stages("complete", "complete", "complete", "complete", "pending");
const FAILED = stages("complete", "complete", "complete", "failed", "pending");
const NOTHING_TO_DO = stages("abstained", "pending", "pending", "pending", "pending");

describe("which step the incident is at", () => {
  it.each([
    [AWAITING_DECISION, "decide"],
    [AWAITING_VERIFY, "verify"],
    [FAILED, "open"],
    [NOTHING_TO_DO, "open"],
    [stages("complete", "complete", "rejected", "pending", "pending"), "open"],
    [stages("complete", "denied", "pending", "pending", "pending"), "open"],
  ] as const)("is %#: %s", (given, step) => {
    expect(consoleStep([...given])).toBe(step);
  });

  it("is 'open' when the backend did not report stages", () => {
    expect(consoleStep([])).toBe("open");
  });
});

describe("the links to the console", () => {
  it("points at this incident's own page in the console", () => {
    expect(consoleUrl(ID)).toBe(`http://localhost:8000/ui/incidents/${ID}/workspace`);
  });

  it("offers Approve and Reject when a decision is waiting", () => {
    render(<ConsoleActions incidentId={ID} stages={AWAITING_DECISION} />);
    const approve = screen.getByRole("link", { name: /^Approve/ });
    const reject = screen.getByRole("link", { name: /^Reject/ });
    expect(approve.getAttribute("href")).toBe(consoleUrl(ID));
    expect(reject.getAttribute("href")).toBe(consoleUrl(ID));
    expect(screen.queryByRole("link", { name: /^Verify/ })).toBeNull();
  });

  it("offers Verify once it has executed and is waiting to be checked", () => {
    render(<ConsoleActions incidentId={ID} stages={AWAITING_VERIFY} />);
    expect(screen.getByRole("link", { name: /^Verify/ }).getAttribute("href")).toBe(consoleUrl(ID));
    expect(screen.queryByRole("link", { name: /^(Approve|Reject)/ })).toBeNull();
  });

  it.each([[FAILED], [NOTHING_TO_DO]])(
    "offers only a plain way into the console otherwise (%#)",
    (given) => {
      render(<ConsoleActions incidentId={ID} stages={given} />);
      expect(screen.getAllByRole("link")).toHaveLength(1);
      expect(screen.getByRole("link", { name: /^Open/ }).getAttribute("href")).toBe(consoleUrl(ID));
    },
  );

  it("opens in a new tab that cannot reach back into the app, and says it opens on this laptop", () => {
    render(<ConsoleActions incidentId={ID} stages={AWAITING_DECISION} />);
    for (const link of screen.getAllByRole("link")) {
      expect(link.getAttribute("target")).toBe("_blank");
      const rel = (link.getAttribute("rel") ?? "").split(/\s+/);
      expect(rel).toContain("noopener");
      expect(rel).toContain("noreferrer");
      expect(link.getAttribute("title")).toContain("this laptop");
    }
    expect(screen.getByText(/decision is made in the backend console/i)).toBeTruthy();
  });

  it("is never a button, so nothing here can approve or run anything", () => {
    render(<ConsoleActions incidentId={ID} stages={AWAITING_DECISION} />);
    expect(screen.queryByRole("button")).toBeNull();
    expect(screen.queryByRole("button", { name: /approve|reject|execute/i })).toBeNull();
  });

  it("renders nothing for an id that is not a real incident id (demo data)", () => {
    const { container } = render(
      <ConsoleActions incidentId="INC-2041" stages={AWAITING_DECISION} />,
    );
    expect(container.textContent).toBe("");
  });
});
