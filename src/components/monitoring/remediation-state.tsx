import { Lock } from "lucide-react";
import { cn } from "@/lib/utils";
import type { RemediationStageView } from "@/lib/incidentgpt/contracts";

/**
 * What the backend console planned, allowed, approved, executed and verified for one incident:
 * the same five stages the investigation graph shows, as a list. Read-only. A stage stays
 * "pending" until a person and the cluster actually acted, so an incident nobody has approved
 * shows three pending stages, not three invented outcomes.
 */

const TONE: Record<RemediationStageView["status"], string> = {
  complete: "text-primary ring-primary/40",
  pending: "text-info ring-info/40",
  // A policy refusal, a rejection and "no automated action" are guards doing their job.
  abstained: "text-warning ring-warning/40",
  denied: "text-warning ring-warning/40",
  rejected: "text-warning ring-warning/40",
  failed: "text-destructive ring-destructive/40",
};

export function RemediationState({ stages }: { stages: RemediationStageView[] }) {
  return (
    <div className="space-y-3">
      <ol className="space-y-2">
        {stages.map((stage) => (
          <li
            key={stage.label}
            data-remediation-stage={stage.label}
            data-status={stage.status}
            className="rounded-md border p-3"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="font-mono text-xs uppercase tracking-wider">{stage.label}</span>
              <span
                className={cn(
                  "rounded-sm px-1.5 py-0.5 font-mono text-[10px] uppercase tracking-wider ring-1",
                  TONE[stage.status],
                )}
              >
                {stage.status}
              </span>
            </div>
            <ul className="mt-1.5 space-y-0.5 text-xs text-muted-foreground">
              {stage.lines.map((line, index) => (
                <li key={index}>{line}</li>
              ))}
            </ul>
          </li>
        ))}
      </ol>
      <p className="flex items-center gap-1 text-[11px] text-muted-foreground">
        <Lock className="size-3" />
        Read-only: approval and execution happen in the backend console. Nothing here can approve
        or run anything.
      </p>
    </div>
  );
}
