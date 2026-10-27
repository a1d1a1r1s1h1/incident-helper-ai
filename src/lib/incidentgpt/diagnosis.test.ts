import { describe, expect, it } from "vitest";
import aiDetailJson from "./fixtures/incident-detail-ai.json";
import fallbackDetailJson from "./fixtures/incident-detail-fallback.json";
import { diagnosisNote, diagnosisViewOf, seenBeforeViewOf } from "./diagnosis";
import { incidentDetailSchema, type IncidentDetail as ApiIncidentDetail } from "./schemas";

const ai = incidentDetailSchema.parse(aiDetailJson);
const fallback = incidentDetailSchema.parse(fallbackDetailJson);
type ApiSeen = NonNullable<ApiIncidentDetail["seen_before"]>;

const seen = (change: Partial<ApiSeen> = {}) =>
  seenBeforeViewOf({ ...ai.seen_before!, ...change })!;

// The wording comes only from the fields the backend recalled: nothing is rounded up to a claim.
describe("the seen-before line", () => {
  it("seen before panel text with history", () => {
    expect(seen().text).toBe("7 times - last fix restart_pod - worked 7 of 7 - about 3 min");
  });

  it("seen before panel says none without history", () => {
    expect(seenBeforeViewOf(fallback.seen_before)!.text).toBe("No similar past incident");
    expect(seenBeforeViewOf(fallback.seen_before)!.cases).toEqual([]);
  });

  it("says nothing when the backend recalled nothing at all (an older backend, or no scope yet)", () => {
    expect(seenBeforeViewOf(undefined)).toBeNull();
    expect(seenBeforeViewOf(null)).toBeNull();
  });

  it("never reads a failure to recall as an empty history", () => {
    const view = seen({
      occurrences: 0,
      attempts: 0,
      recent_cases: [],
      unavailable: "OperationalError",
    });
    expect(view.text).toBe("Past incidents could not be read (OperationalError)");
    expect(view.text).not.toMatch(/no similar/i);
  });

  it("counts one occurrence as one time", () => {
    expect(seen({ occurrences: 1 }).text).toMatch(/^1 time - /);
  });

  it("states how often the last fix worked, failures included", () => {
    const view = seen({
      actions: [{ action: "restart_pod", verified: 3, not_verified: 1 }],
      average_seconds_to_resolve: 45,
    });
    expect(view.text).toBe("7 times - last fix restart_pod - worked 3 of 4 - about 45 s");
  });

  it("says no fix was recorded when every attempt was a rejection", () => {
    const view = seen({
      occurrences: 2,
      attempts: 2,
      actions: [],
      average_seconds_to_resolve: null,
      recent_cases: seen().cases.map((c) => ({
        case_id: c.id,
        concluded_at: "2026-10-26T18:00:00Z",
        outcome: "rejected",
        action: null,
        workload: "payment",
        confirmation: "unconfirmed",
        disputed: false,
      })),
    });
    expect(view.text).toBe("2 times - no fix recorded");
  });

  it("leaves the time out when none was resolved, and uses hours for a long one", () => {
    expect(seen({ average_seconds_to_resolve: null }).text).not.toMatch(/about/);
    expect(seen({ average_seconds_to_resolve: 7200 }).text).toMatch(/about 2 h$/);
  });

  it("describes each past case, and does not call a verified fix a confirmed diagnosis", () => {
    const [first, , last] = seen().cases;
    expect(first!.text).toBe("2026-10-26 18:02 UTC · verified · restart_pod · cause confirmed");
    expect(last!.text).toBe("2026-10-26 18:00 UTC · verified · restart_pod · cause not confirmed");
  });

  it("labels a disputed case as disputed", () => {
    const view = seen({
      recent_cases: [{ ...ai.seen_before!.recent_cases[0]!, disputed: true }],
    });
    expect(view.cases[0]!.text).toMatch(/ · disputed$/);
  });
});

describe("the diagnosis as the UI holds it", () => {
  it("is null for an older backend, which said nothing about it", () => {
    expect(diagnosisViewOf(undefined)).toBeNull();
    expect(diagnosisViewOf(null)).toBeNull();
  });

  it("keeps the backend's label and the reason a fallback happened", () => {
    expect(diagnosisViewOf(fallback.effective_diagnosis)).toMatchObject({
      label: "rules (AI unavailable)",
      fallbackReason: "timeout",
    });
  });
});

describe("the note under the verdict", () => {
  const eff = (change: object) => diagnosisViewOf({ ...ai.effective_diagnosis!, ...change });

  it("keeps the rules-only wording for an older backend and for a plain rules diagnosis", () => {
    const rules = "Rules-based diagnosis — the live pipeline does not use an LLM.";
    expect(diagnosisNote(null)).toBe(rules);
    expect(diagnosisNote(eff({ source: "rules", label: "rules", model: null }))).toBe(rules);
  });

  it("says who made an AI diagnosis, and how sure and how grounded it was", () => {
    expect(diagnosisNote(eff({}))).toBe(
      "Diagnosed by the AI (lovable-gateway:google/gemini-3.8-flash), from the rules' evidence and ranking. " +
        "Confidence 0.85; every citation exists in this incident's evidence.",
    );
    expect(diagnosisNote(eff({ grounded: false }))).toMatch(/not all of its citations/);
  });

  it("explains each fallback by its reason, never as the AI's answer", () => {
    const why = (fallbackReason: string, label: string) =>
      diagnosisNote(eff({ source: "rules", label, fallback_reason: fallbackReason, model: null }));
    expect(why("timeout", "rules (AI unavailable)")).toMatch(/did not answer in time/);
    expect(why("ai_failed", "rules (AI unavailable)")).toMatch(/call failed/);
    expect(why("ungrounded", "rules (AI answer ungrounded)")).toMatch(
      /not in this incident's evidence/,
    );
    expect(why("not_run", "rules (AI did not run)")).toMatch(/did not run for this incident/);
    for (const reason of ["timeout", "ai_failed", "ungrounded", "not_run"]) {
      expect(why(reason, "x")).toMatch(/^The rules' conclusion stands/);
    }
  });

  it("says an abstention is an abstention, and a proposal is not planned from", () => {
    expect(diagnosisNote(eff({ state: "abstained", category: null }))).toMatch(
      /^The AI abstained: it named no cause/,
    );
    expect(
      diagnosisNote(eff({ state: "proposed", category: null, proposed_cause: "dns_failure" })),
    ).toMatch(/outside the remediation catalog/);
  });

  it("says the AI is still working while it is pending", () => {
    expect(
      diagnosisNote(eff({ state: "pending", category: null, label: "the AI is reasoning" })),
    ).toBe("the AI is reasoning");
  });
});
