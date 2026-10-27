import { cn } from "@/lib/utils";
import type { DiagnosisView, IncidentSummary, SeenBeforeView } from "@/lib/incidentgpt/contracts";
import { diagnosisText } from "@/lib/incidentgpt/diagnosis";
import { humanize } from "@/lib/incidentgpt/format";
import { Panel } from "./primitives";

/**
 * The diagnosis and the incident memory on the investigation page (ADR-010, ADR-011 in the backend repo).
 *
 * The label is the backend's own ("AI diagnosis", "AI abstained", "rules (AI unavailable)"...) and is shown as
 * it is: this UI never works out for itself who made the diagnosis. The AI's rationale and the past cases are
 * text a model or a person wrote: rendered as plain text, never as HTML.
 */

const TONE = {
  ai: "text-info ring-info/40",
  fallback: "text-warning ring-warning/40",
  rules: "text-muted-foreground ring-border",
} as const;

/** Which colour a label gets: the AI's own, a fallback to the rules (says why in its text), or plain rules. */
function toneOf(label: string, source: "rules" | "ai"): keyof typeof TONE {
  if (source === "ai") return "ai";
  return label === "rules" ? "rules" : "fallback";
}

/** The label as a small pill. */
export function DiagnosisPill({
  label,
  source,
  ...rest
}: {
  label: string;
  source: "rules" | "ai";
} & React.HTMLAttributes<HTMLSpanElement>) {
  return (
    <span
      {...rest}
      className={cn(
        "rounded-sm px-1.5 py-0.5 font-mono text-[10px] uppercase tracking-wider ring-1",
        TONE[toneOf(label, source)],
        rest.className,
      )}
    >
      {label}
    </span>
  );
}

/**
 * The diagnosis cell of an incident list row: the cause, with the backend's label when it adds something
 * ("AI diagnosis", "rules (AI unavailable)"). The score beside it is the RULES' weighted sum, so it is shown
 * only when the rules made the diagnosis: next to an AI category it would read as the AI's confidence.
 */
export function CauseCell({ row }: { row: IncidentSummary }) {
  const text = diagnosisText(row, "list");
  return (
    <>
      {text}
      {row.diagnosisLabel !== "rules" && row.diagnosisLabel !== text && (
        <DiagnosisPill label={row.diagnosisLabel} source={row.diagnosisSource} className="ml-1.5" />
      )}
      {row.topScore != null && row.diagnosisSource === "rules" && (
        <span
          className="ml-1 font-mono text-foreground"
          title="Weighted-sum score (0-1), not a probability"
        >
          score {row.topScore.toFixed(2)}
        </span>
      )}
    </>
  );
}

/** What the AI made of this incident, when the AI is the one that decided (or is still deciding). */
export function AiDiagnosis({ diagnosis }: { diagnosis: DiagnosisView }) {
  const meta = [
    diagnosis.model,
    diagnosis.confidence !== null && `confidence ${diagnosis.confidence.toFixed(2)}`,
    diagnosis.grounded === true && "citations grounded",
    diagnosis.grounded === false && "grounding check failed",
  ].filter(Boolean);
  return (
    <div data-ai-diagnosis className="space-y-3 text-sm">
      <p className="flex flex-wrap items-center gap-2">
        <DiagnosisPill label={diagnosis.label} source="ai" />
        {diagnosis.state === "diagnosed" && diagnosis.category && (
          <span className="font-medium">{humanize(diagnosis.category)}</span>
        )}
      </p>
      {diagnosis.state === "proposed" && diagnosis.proposedCause && (
        <p>
          Proposed cause: <span className="font-medium">{diagnosis.proposedCause}</span>. It is not
          in the remediation catalog, so no action is planned from it.
        </p>
      )}
      {diagnosis.state === "abstained" && !diagnosis.explanation && (
        <p className="text-muted-foreground">The AI named no cause.</p>
      )}
      {diagnosis.state === "pending" && (
        <p className="text-muted-foreground">
          The AI has not answered yet. The rules' ranking is below.
        </p>
      )}
      {diagnosis.explanation && <p className="leading-relaxed">{diagnosis.explanation}</p>}
      {meta.length > 0 && (
        <p className="font-mono text-[11px] text-muted-foreground">{meta.join(" · ")}</p>
      )}
      {diagnosis.similarCases.length > 0 && (
        <p className="text-xs text-muted-foreground">
          It was shown {diagnosis.similarCases.length} past{" "}
          {diagnosis.similarCases.length === 1 ? "incident" : "incidents"} as history, not as
          evidence about this one.
        </p>
      )}
      {diagnosis.casesUnavailable && (
        <p className="text-xs text-warning">
          Past incidents could not be read for this diagnosis ({diagnosis.casesUnavailable}).
        </p>
      )}
    </div>
  );
}

/** What the incident memory recalls for an incident like this one: a record of history, not a verdict. */
export function SeenBeforePanel({ seen }: { seen: SeenBeforeView }) {
  return (
    <div data-seen-before>
      <Panel title="Seen before">
        <div className="space-y-2 text-sm">
          <p className={cn(seen.unavailable && "text-warning")}>{seen.text}</p>
          {seen.cases.length > 0 && (
            <ul
              aria-label="Recent cases"
              className="space-y-1 font-mono text-[11px] text-muted-foreground"
            >
              {seen.cases.map((c) => (
                <li key={c.id} className="break-words">
                  {c.text}
                </li>
              ))}
            </ul>
          )}
          <p className="text-xs text-muted-foreground">
            A record of what happened before, not proof that this incident is the same. A fix that
            worked does not confirm that its diagnosis was right.
          </p>
        </div>
      </Panel>
    </div>
  );
}
