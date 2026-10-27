/**
 * The LLM result as the UI shows it beside the pipeline. Shadow means the model was run BESIDE the
 * backend's pipeline (ADR-007 in the backend repo): it did not feed the diagnosis, so it is carried as
 * its own labelled thing. When the AI made the diagnosis (ADR-010) the backend says so in
 * `effective_diagnosis` (see diagnosis.ts); this file never decides that.
 *
 * Pure and browser-safe: no I/O, no secrets.
 */
import type { ShadowView } from "./contracts";
import type { IncidentDetail as ApiIncidentDetail } from "./schemas";

/** The view of one `shadow` section; null if the backend sent none (off, not reached, or older). */
export function shadowViewOf(
  shadow: ApiIncidentDetail["shadow"],
  rulesCategory: string | null,
): ShadowView | null {
  if (!shadow) return null;
  // An abstention names no cause, so it neither agrees nor disagrees with the rules.
  const picked = shadow.decision === "abstain" ? null : shadow.selected_hypothesis;
  return {
    provider: shadow.provider,
    model: shadow.model,
    promptVersion: shadow.prompt_version,
    generatedAt: shadow.generated_at,
    durationSeconds: shadow.duration_seconds,
    decision: shadow.decision,
    selectedHypothesis: shadow.selected_hypothesis,
    alternativeHypothesis: shadow.alternative_hypothesis,
    confidence: shadow.reasoning_confidence,
    needsMoreData: shadow.needs_more_data,
    rationale: shadow.rationale,
    supportingEvidence: shadow.supporting_evidence,
    contradictoryEvidence: shadow.contradictory_evidence,
    grounded: shadow.grounded,
    groundingProblems: shadow.grounding_problems,
    retrieval: shadow.retrieval
      ? {
          enabled: shadow.retrieval.enabled,
          error: shadow.retrieval.error,
          chunks: shadow.retrieval.chunk_ids.length,
          knowledgeVersions: shadow.retrieval.knowledge_versions,
        }
      : null,
    rulesCategory,
    agreesWithRules: picked && rulesCategory ? picked === rulesCategory : null,
  };
}
