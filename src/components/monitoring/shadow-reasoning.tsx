import { cn } from "@/lib/utils";
import type { ShadowView } from "@/lib/incidentgpt/contracts";
import { formatUtc, humanize } from "@/lib/incidentgpt/format";

/**
 * What an LLM said about this incident when it was run BESIDE the backend's pipeline (shadow).
 * It is not the diagnosis -- the diagnosis is the rules' -- and nothing acted on it, so it is
 * labelled as shadow and shown next to what the rules concluded, never in place of it.
 *
 * The rationale and the citations are text a model wrote: rendered as plain text, never as HTML.
 */

function Side({ label, value, tone }: { label: string; value: string; tone?: "shadow" }) {
  return (
    <div className={cn("rounded-md border p-3", tone === "shadow" && "border-dashed")}>
      <p className="font-mono text-[10px] uppercase tracking-wider text-muted-foreground">
        {label}
      </p>
      <p className="mt-1 font-medium">{value}</p>
    </div>
  );
}

function agreement(agrees: boolean | null): string {
  if (agrees === null) return "No comparison: one side named no cause.";
  return agrees
    ? "The LLM and the rules named the same cause."
    : "The LLM named a different cause from the rules.";
}

function grounding(shadow: ShadowView): { text: string; bad: boolean } {
  if (shadow.grounded === null) return { text: "Citation checking was not reported.", bad: false };
  if (shadow.grounded) {
    return { text: "Every id it cited exists in this incident's evidence.", bad: false };
  }
  return {
    text: `Not grounded: ${shadow.groundingProblems.join("; ") || "a citation could not be checked"}.`,
    bad: true,
  };
}

export function ShadowReasoning({ shadow }: { shadow: ShadowView }) {
  const abstained = shadow.decision === "abstain";
  const llmValue = abstained
    ? "Abstained"
    : shadow.selectedHypothesis
      ? `${humanize(shadow.selectedHypothesis)}${
          shadow.confidence === null ? "" : ` (confidence ${shadow.confidence.toFixed(2)})`
        }`
      : "No cause named";
  const check = grounding(shadow);
  const meta = [
    `${shadow.provider ?? "?"}:${shadow.model ?? "?"}`,
    shadow.promptVersion && `prompt v${shadow.promptVersion}`,
    shadow.retrieval?.enabled &&
      !shadow.retrieval.error &&
      `${shadow.retrieval.chunks} runbook chunks${
        shadow.retrieval.knowledgeVersions.length > 0
          ? ` (knowledge ${shadow.retrieval.knowledgeVersions.join(", ")})`
          : ""
      }`,
    shadow.retrieval?.error && "runbook retrieval failed",
    shadow.durationSeconds !== null && `took ${shadow.durationSeconds}s`,
    shadow.generatedAt && formatUtc(shadow.generatedAt),
  ].filter(Boolean);

  return (
    <div data-shadow-reasoning className="space-y-3 text-sm">
      <p className="flex flex-wrap items-center gap-2">
        <span className="rounded-sm px-1.5 py-0.5 font-mono text-[10px] uppercase tracking-wider text-info ring-1 ring-info/40">
          shadow
        </span>
        <span className="text-xs text-muted-foreground">
          An LLM was run beside the pipeline. This is not the diagnosis, and nothing acted on it.
        </span>
      </p>
      <div className="grid gap-2 sm:grid-cols-2">
        <Side
          label="Rules (the diagnosis)"
          value={shadow.rulesCategory ? humanize(shadow.rulesCategory) : "No cause named"}
        />
        <Side label="LLM (shadow)" value={llmValue} tone="shadow" />
      </div>
      <p className="text-xs text-muted-foreground">{agreement(shadow.agreesWithRules)}</p>
      {shadow.rationale && <p className="leading-relaxed">{shadow.rationale}</p>}
      {shadow.needsMoreData && (
        <p className="text-xs text-warning">The LLM said it needed more data.</p>
      )}
      {shadow.supportingEvidence.length > 0 && (
        <div>
          <p className="text-xs text-muted-foreground">It cited as supporting</p>
          <ul aria-label="Supporting citations" className="font-mono text-xs">
            {shadow.supportingEvidence.map((ref) => (
              <li key={ref} className="break-all">
                {ref}
              </li>
            ))}
          </ul>
        </div>
      )}
      {shadow.contradictoryEvidence.length > 0 && (
        <div>
          <p className="text-xs text-muted-foreground">It cited as contradicting</p>
          <ul aria-label="Contradicting citations" className="font-mono text-xs">
            {shadow.contradictoryEvidence.map((ref) => (
              <li key={ref} className="break-all">
                {ref}
              </li>
            ))}
          </ul>
        </div>
      )}
      <p className={cn("text-xs", check.bad ? "text-warning" : "text-muted-foreground")}>
        {check.text}
      </p>
      <p className="font-mono text-[11px] text-muted-foreground">{meta.join(" · ")}</p>
    </div>
  );
}
