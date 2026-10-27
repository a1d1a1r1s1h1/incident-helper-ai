/**
 * The diagnosis and the incident memory as the UI shows them (ADR-010, ADR-011 in the backend repo).
 *
 * - The diagnosis is the AI's when the AI decided, and the rules' when it did not. The backend says which
 *   (`effective_diagnosis.source`) and labels it; the UI shows that label as is and never works out for
 *   itself who decided. An AI abstention stays an abstention: it is not "the rules' category".
 * - The incident memory is a record of history: how often an incident like this was seen, what was tried,
 *   how it turned out. The line is worded only from the fields recalled. A failure to read the past is
 *   shown as that, never as an empty history, and a verified fix is never called a confirmed diagnosis.
 *
 * Pure and browser-safe: no I/O, no secrets.
 */
import type { DiagnosisView, IncidentSummary, SeenBeforeView } from "./contracts";
import { formatUtc } from "./format";
import type { EffectiveDiagnosis, SeenBefore } from "./schemas";

/** The view of one `effective_diagnosis`; null if the backend sent none (an older backend). */
export function diagnosisViewOf(eff: EffectiveDiagnosis | null | undefined): DiagnosisView | null {
  if (!eff) return null;
  return {
    state: eff.state,
    source: eff.source,
    label: eff.label,
    category: eff.category,
    proposedCause: eff.proposed_cause,
    explanation: eff.explanation,
    confidence: eff.confidence,
    model: eff.model,
    grounded: eff.grounded,
    fallbackReason: eff.fallback_reason,
    similarCases: eff.similar_cases,
    casesUnavailable: eff.cases_unavailable,
    generatedAt: eff.generated_at,
  };
}

const RULES_NOTE = "Rules-based diagnosis — the live pipeline does not use an LLM.";

const FALLBACK_REASON: Record<NonNullable<DiagnosisView["fallbackReason"]>, string> = {
  timeout: "the AI did not answer in time.",
  ai_failed: "the AI call failed.",
  ungrounded:
    "the AI's answer was not used: it cited something that is not in this incident's evidence.",
  not_run: "the AI did not run for this incident.",
};

/** The sentence under the verdict that says who made the diagnosis. */
export function diagnosisNote(view: DiagnosisView | null): string {
  if (!view) return RULES_NOTE;
  if (view.state === "pending") return view.label;
  if (view.source === "ai") {
    if (view.state === "abstained") {
      return "The AI abstained: it named no cause, so nothing is planned from the rules' ranking.";
    }
    if (view.state === "proposed") {
      return "The AI proposed a cause outside the remediation catalog; no action is planned from it.";
    }
    const confidence =
      view.confidence === null
        ? "Confidence not reported"
        : `Confidence ${view.confidence.toFixed(2)}`;
    const grounding =
      view.grounded === null
        ? "grounding not reported"
        : view.grounded
          ? "every citation exists in this incident's evidence"
          : "not all of its citations exist in this incident's evidence";
    return (
      `Diagnosed by the AI (${view.model ?? "unknown model"}), from the rules' evidence and ranking. ` +
      `${confidence}; ${grounding}.`
    );
  }
  return view.fallbackReason
    ? `The rules' conclusion stands: ${FALLBACK_REASON[view.fallbackReason]}`
    : RULES_NOTE;
}

type CauseFields = Pick<
  IncidentSummary,
  "diagnosisState" | "diagnosisSource" | "diagnosisLabel" | "rootCauseSummary"
>;

/**
 * The cause a list row or a dashboard line shows. An AI abstention reads as one, never as the category the
 * rules ranked; a proposal outside the catalog says so; a pending AI says what it is doing.
 */
export function diagnosisText(row: CauseFields, style: "list" | "dashboard"): string {
  const none = style === "list" ? "—" : "pending";
  switch (row.diagnosisState) {
    case "diagnosed":
      return row.rootCauseSummary ?? none;
    case "abstained":
      return row.diagnosisSource === "ai"
        ? "AI abstained"
        : style === "list"
          ? "No diagnosis (abstained)"
          : "abstained";
    case "proposed":
      return "AI proposes a cause outside the catalog";
    case "pending":
      return row.diagnosisSource === "ai" ? row.diagnosisLabel : none;
  }
}

const plural = (count: number, one: string, many: string) => `${count} ${count === 1 ? one : many}`;

/** "about 45 s", "about 3 min", "about 2 h": rounded, and said to be. */
function about(seconds: number): string {
  if (seconds < 90) return `about ${Math.round(seconds)} s`;
  if (seconds < 90 * 60) return `about ${Math.round(seconds / 60)} min`;
  return `about ${Math.round(seconds / 3600)} h`;
}

// A verified fix does not confirm a diagnosis (a restart clears many unrelated conditions), so a case says
// separately how its cause was confirmed. A value this UI does not know is shown as the backend wrote it.
const CONFIRMATION: Record<string, string> = {
  ground_truth: "cause confirmed",
  human: "cause confirmed",
  unconfirmed: "cause not confirmed",
};

function seenBeforeLine(seen: SeenBefore): string {
  if (seen.unavailable) return `Past incidents could not be read (${seen.unavailable})`;
  if (seen.occurrences === 0) return "No similar past incident";
  const parts = [plural(seen.occurrences, "time", "times")];
  const last = seen.recent_cases.find((c) => c.action !== null);
  if (last?.action) {
    parts.push(`last fix ${last.action}`);
    const stat = seen.actions.find((a) => a.action === last.action);
    if (stat) parts.push(`worked ${stat.verified} of ${stat.verified + stat.not_verified}`);
  } else {
    parts.push("no fix recorded");
  }
  if (seen.average_seconds_to_resolve !== null) parts.push(about(seen.average_seconds_to_resolve));
  return parts.join(" - ");
}

/** The view of one `seen_before`; null if the backend recalled nothing (older, or the incident has no scope yet). */
export function seenBeforeViewOf(seen: SeenBefore | null | undefined): SeenBeforeView | null {
  if (!seen) return null;
  return {
    occurrences: seen.occurrences,
    attempts: seen.attempts,
    lastSeen: seen.last_seen,
    unavailable: seen.unavailable,
    text: seenBeforeLine(seen),
    cases: seen.recent_cases.map((c) => ({
      id: c.case_id,
      text:
        `${formatUtc(c.concluded_at)} · ${c.outcome} · ${c.action ?? "no action"} · ` +
        (CONFIRMATION[c.confirmation] ?? c.confirmation) +
        (c.disputed ? " · disputed" : ""),
    })),
  };
}
