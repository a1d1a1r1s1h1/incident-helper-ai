import { ExternalLink } from "lucide-react";
import { cn } from "@/lib/utils";
import type { RemediationStageView } from "@/lib/incidentgpt/contracts";
import { UUID_PATTERN } from "@/lib/incidentgpt/schemas";

/**
 * Approve, Reject and Verify for an incident, as links into the backend console.
 *
 * The decision is made THERE, never here: the backend's API is read-only, the public gateway has no write
 * route, and the console's own login protects the form that approves (and executes) a plan. So these are
 * links, not buttons: they open this incident's console page on the demo laptop (`localhost:8000`, the same
 * address the console is served on), which is where the real Approve, Reject and Verify controls are. They
 * fix the practical problem of finding the right incident in a long list; they do not approve anything.
 *
 * Which links show follows what the backend reports for the incident's five remediation stages, nothing else.
 */
export const CONSOLE_URL = "http://localhost:8000";

export function consoleUrl(incidentId: string): string {
  return `${CONSOLE_URL}/ui/incidents/${incidentId}/workspace`;
}

export type ConsoleStep = "decide" | "verify" | "open";

/** Where the incident is: waiting for a decision, waiting to be verified, or neither. */
export function consoleStep(stages: RemediationStageView[]): ConsoleStep {
  const status = (label: string) => stages.find((stage) => stage.label === label)?.status;
  if (
    status("Plan") === "complete" &&
    status("Policy check") === "complete" &&
    status("Human approval") === "pending"
  ) {
    return "decide";
  }
  if (status("Execution") === "complete" && status("Verification") === "pending") return "verify";
  return "open";
}

const LINK =
  "inline-flex items-center gap-1.5 rounded-md border px-3 py-1.5 text-xs font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

export function ConsoleActions({
  incidentId,
  stages,
  className,
}: {
  incidentId: string;
  stages: RemediationStageView[];
  className?: string;
}) {
  // Demo data has ids like INC-2041: there is no such incident in the console to open.
  if (!UUID_PATTERN.test(incidentId)) return null;
  const href = consoleUrl(incidentId);
  const step = consoleStep(stages);

  const link = (label: string, tone: string) => (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      title={`${label} for this incident in the backend console, which opens on this laptop (localhost:8000).`}
      className={cn(LINK, tone)}
    >
      {label}
      <ExternalLink className="size-3" aria-hidden />
    </a>
  );

  return (
    <div className={cn("space-y-2", className)}>
      <div className="flex flex-wrap items-center gap-2">
        {step === "decide" && (
          <>
            {link("Approve in console", "border-primary/60 text-primary hover:bg-primary/10")}
            {link("Reject in console", "border-border text-muted-foreground hover:bg-accent")}
          </>
        )}
        {step === "verify" &&
          link("Verify in console", "border-primary/60 text-primary hover:bg-primary/10")}
        {step === "open" &&
          link("Open in console", "border-border text-muted-foreground hover:bg-accent")}
      </div>
      <p className="text-[11px] text-muted-foreground">
        The decision is made in the backend console, on this laptop; these open this incident's page
        there.
      </p>
    </div>
  );
}
