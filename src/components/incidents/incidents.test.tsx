import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import detail from "@/lib/incidentgpt/fixtures/incident-detail.json";
import incidents from "@/lib/incidentgpt/fixtures/incidents.json";
import { incidentDetailSchema, incidentListSchema } from "@/lib/incidentgpt/schemas";
import { LoadError, SourceBanner } from "./data-state";
import { IncidentDetailView } from "./incident-detail";
import { IncidentTable } from "./incident-table";

afterEach(cleanup);

const list = incidentListSchema.parse(incidents);
const full = incidentDetailSchema.parse(detail);

describe("the incident table", () => {
  it("shows one row per incident, under a header", () => {
    render(<IncidentTable items={list.items} onOpen={() => {}} />);
    expect(screen.getAllByRole("row")).toHaveLength(list.items.length + 1);
  });

  it("shows each incident's workload, diagnosis and score", () => {
    render(<IncidentTable items={list.items} onOpen={() => {}} />);
    const decided = list.items.find((i) => i.top_category && i.top_score !== null)!;
    const row = screen
      .getAllByRole("row")
      .find((r) => within(r).queryByText(decided.top_category!))!;
    expect(row).toBeTruthy();
    expect(within(row).getByText(decided.top_score!.toFixed(2))).toBeTruthy();
  });

  it("opens an incident when its workload is clicked", () => {
    const onOpen = vi.fn();
    render(<IncidentTable items={list.items.slice(0, 1)} onOpen={onOpen} />);
    const link = screen.getByRole("link", { name: list.items[0]!.workload! });
    expect(link.getAttribute("href")).toBe(`/incidents/${list.items[0]!.incident_id}`);
    fireEvent.click(link);
    expect(onOpen).toHaveBeenCalledWith(list.items[0]!.incident_id);
  });

  it("says an old incident is aged out, and never calls anything resolved", () => {
    render(<IncidentTable items={list.items} onOpen={() => {}} />);
    expect(screen.getAllByText(/aged out/i).length).toBeGreaterThan(0);
    expect(document.body.textContent).not.toMatch(/resolved/i);
  });

  it("shows an abstention as an abstention, not as a blank diagnosis", () => {
    const abstained = list.items.filter((i) => i.abstained);
    expect(abstained.length).toBeGreaterThan(0);
    render(<IncidentTable items={abstained.slice(0, 1)} onOpen={() => {}} />);
    expect(screen.getByText(/abstained/i)).toBeTruthy();
  });

  it("says how many signals were collapsed into an incident", () => {
    const grouped = list.items.find((i) => i.signal_count > 1);
    if (!grouped) return; // the recorded list may not contain a group
    render(<IncidentTable items={[grouped]} onOpen={() => {}} />);
    expect(screen.getByText(new RegExp(`${grouped.signal_count} signals`))).toBeTruthy();
  });

  it("says so when there are no incidents", () => {
    render(<IncidentTable items={[]} onOpen={() => {}} />);
    expect(screen.getByText(/no incidents/i)).toBeTruthy();
  });
});

describe("the incident detail", () => {
  it("leads with the plain-language headline and verdict", () => {
    render(<IncidentDetailView incident={full} />);
    expect(screen.getByText(full.narrative.headline)).toBeTruthy();
    expect(screen.getByText(full.narrative.verdict.summary)).toBeTruthy();
  });

  it("lists the ranked hypotheses with their scores, strongest first", () => {
    render(<IncidentDetailView incident={full} />);
    const list = screen.getByRole("list", { name: /ranked hypotheses/i });
    const items = within(list).getAllByRole("listitem");
    expect(items).toHaveLength(full.correlation!.hypotheses.length);
    expect(within(items[0]!).getByText(full.correlation!.hypotheses[0]!.category)).toBeTruthy();
    expect(
      within(items[0]!).getByText(full.correlation!.hypotheses[0]!.hypothesis_score.toFixed(2)),
    ).toBeTruthy();
  });

  it("shows every evidence feature with where it came from", () => {
    render(<IncidentDetailView incident={full} />);
    const table = screen.getByRole("table", { name: /evidence/i });
    expect(within(table).getAllByRole("row")).toHaveLength(full.evidence.length + 1);
    const oom = full.evidence.find((e) => e.feature === "oom_killed_count")!;
    expect(within(table).getByText("oom_killed_count")).toBeTruthy();
    // one reference can support several features, so it may appear more than once
    expect(within(table).getAllByText(oom.evidence_refs[0]!).length).toBeGreaterThan(0);
  });

  it("shows the frozen snapshot and its hash", () => {
    render(<IncidentDetailView incident={full} />);
    expect(screen.getByText(full.snapshot!.evidence_snapshot_id)).toBeTruthy();
    expect(screen.getByText(full.snapshot!.snapshot_hash!)).toBeTruthy();
  });

  it("shows the scope, including what sits upstream", () => {
    render(<IncidentDetailView incident={full} />);
    expect(screen.getAllByText(full.scope!.pod!).length).toBeGreaterThan(0);
    expect(screen.getAllByText(full.scope!.upstream_services[0]!).length).toBeGreaterThan(0);
  });

  it("says the diagnosis is rules-based, because no LLM runs in the live pipeline", () => {
    render(<IncidentDetailView incident={full} />);
    expect(screen.getByText(/rules-based/i)).toBeTruthy();
  });

  it("says an old open incident is aged out rather than resolved", () => {
    render(<IncidentDetailView incident={full} />);
    expect(screen.getAllByText(/aged out/i).length).toBeGreaterThan(0);
    expect(document.body.textContent).not.toMatch(/resolved/i);
  });

  it("copes with an incident that has nothing built yet", () => {
    const bare = {
      ...full,
      scope: null,
      correlation: null,
      evidence: [],
      evidence_pointers: null,
      snapshot: null,
    };
    render(<IncidentDetailView incident={bare} />);
    expect(screen.getByText(/not been built yet|no evidence/i)).toBeTruthy();
  });
});

describe("telling the operator where the data came from", () => {
  it("labels sample data loudly, so it cannot be mistaken for live", () => {
    render(<SourceBanner source="fixture" />);
    const banner = screen.getByRole("status");
    expect(banner.textContent).toMatch(/recorded sample/i);
    expect(banner.textContent).toMatch(/not live/i);
  });

  it("labels live data as live", () => {
    render(<SourceBanner source="live" />);
    expect(screen.getByRole("status").textContent).toMatch(/live/i);
    expect(screen.getByRole("status").textContent).not.toMatch(/sample/i);
  });

  it("explains a failure, and says what to check", () => {
    render(
      <LoadError
        error={{ kind: "not_configured", message: "IncidentGPT API is not configured" }}
      />,
    );
    const alert = screen.getByRole("alert");
    expect(alert.textContent).toMatch(/not configured/i);
    expect(alert.textContent).toMatch(/INCIDENTGPT_API_URL/);
  });

  it("explains an unreachable backend without offering sample data instead", () => {
    render(
      <LoadError
        error={{ kind: "unreachable", message: "Could not reach the IncidentGPT backend" }}
      />,
    );
    const alert = screen.getByRole("alert");
    expect(alert.textContent).toMatch(/could not reach/i);
    expect(alert.textContent).not.toMatch(/showing sample|fixture data/i);
  });
});
