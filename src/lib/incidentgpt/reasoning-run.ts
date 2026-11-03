/**
 * An AI reasoning run as the UI shows it: what the model decided, whether its citations were grounded and
 * what it retrieved. Whether the run IS the diagnosis is the backend's to say (`effective_diagnosis`, see
 * diagnosis.ts); this file never decides that.
 *
 * Pure and browser-safe: no I/O, no secrets.
 */
import type { ReasoningRunView } from "./contracts";
import type { IncidentDetail as ApiIncidentDetail } from "./schemas";

type ApiReasoningRun = NonNullable<ApiIncidentDetail["reasoning_run"]>;

/** The view of one reasoning run; null if the backend sent none (off, not reached, or older). */
export function reasoningRunViewOf(
  run: ApiReasoningRun | null | undefined,
  rulesCategory: string | null,
): ReasoningRunView | null {
  if (!run) return null;
  // An abstention names no cause, so it neither agrees nor disagrees with the rules.
  const picked = run.decision === "abstain" ? null : run.selected_hypothesis;
  return {
    provider: run.provider,
    model: run.model,
    promptVersion: run.prompt_version,
    generatedAt: run.generated_at,
    durationSeconds: run.duration_seconds,
    decision: run.decision,
    selectedHypothesis: run.selected_hypothesis,
    alternativeHypothesis: run.alternative_hypothesis,
    confidence: run.reasoning_confidence,
    needsMoreData: run.needs_more_data,
    rationale: run.rationale,
    supportingEvidence: run.supporting_evidence,
    contradictoryEvidence: run.contradictory_evidence,
    grounded: run.grounded,
    groundingProblems: run.grounding_problems,
    retrieval: run.retrieval
      ? {
          enabled: run.retrieval.enabled,
          error: run.retrieval.error,
          chunks: run.retrieval.chunk_ids.length,
          knowledgeVersions: run.retrieval.knowledge_versions,
        }
      : null,
    rulesCategory,
    agreesWithRules: picked && rulesCategory ? picked === rulesCategory : null,
  };
}
