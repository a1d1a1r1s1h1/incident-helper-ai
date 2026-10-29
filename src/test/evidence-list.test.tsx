import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { EvidenceList } from "@/components/monitoring/investigation";
import type { Evidence } from "@/lib/incidentgpt/contracts";

// A derived feature's excerpt is the feature name plus its raw numbers as one unbroken run of JSON. In a
// grid column sized `1fr` (which is `minmax(auto, 1fr)`) that run cannot shrink below its own width, so
// `break-words` never gets to wrap it and it pushes out of the box. jsdom does no layout, so these pin the
// classes that make a column shrinkable; the overflow itself was measured in a real browser.

const LONG =
  'error_rate_delta: -1 · {"baseline_errors":51,"incident_errors":0,"baseline_rate_per_s":0.085,"incident_rate_per_s":0}';

const items: Evidence[] = [
  { id: "e1", source: "derived", at: null, resource: "loki:demo", excerpt: LONG },
  { id: "e2", source: "derived", at: null, resource: null, excerpt: "x".repeat(300) },
];

afterEach(() => cleanup());

describe("the evidence list's long excerpts", () => {
  const rows = () => Array.from(document.querySelectorAll("ul > li"));

  it("shows every excerpt whole, never cut off", () => {
    render(<EvidenceList items={items} />);
    expect(screen.getByText(LONG)).toBeTruthy();
    expect(screen.getByText("x".repeat(300))).toBeTruthy();
  });

  it("gives the excerpt a column that can shrink, on a narrow screen and a wide one", () => {
    render(<EvidenceList items={items} />);
    expect(rows()).toHaveLength(2);
    for (const row of rows()) {
      const classes = row.className.split(/\s+/);
      // Below `sm` the row is one column; from `sm` the last of four. Neither may be a bare `1fr`.
      expect(classes).toContain("grid-cols-[minmax(0,1fr)]");
      expect(classes).toContain("sm:grid-cols-[60px_80px_180px_minmax(0,1fr)]");
      expect(row.className).not.toMatch(/\b1fr\]/);
    }
  });

  it("lets the excerpt itself shrink and wrap anywhere", () => {
    render(<EvidenceList items={items} />);
    for (const row of rows()) {
      const excerpt = row.lastElementChild!;
      expect(excerpt.className).toContain("min-w-0");
      expect(excerpt.className).toContain("break-words");
    }
  });

  it("keeps the highlight on a highlighted row", () => {
    render(<EvidenceList items={items} highlight={["e2"]} />);
    expect(rows()[0]!.className).not.toContain("bg-primary/5");
    expect(rows()[1]!.className).toContain("bg-primary/5");
  });
});
