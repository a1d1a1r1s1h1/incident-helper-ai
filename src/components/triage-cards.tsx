import type { UIMessage } from "ai";
import { AlertTriangle, CheckCircle2, ShieldAlert, ShieldCheck, XCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

const CITE_RE = /\[log:(\d+)\]/g;

/** Every log id that real tool outputs returned in this conversation. */
export function collectEvidenceIds(messages: UIMessage[]): Set<number> {
  const ids = new Set<number>();
  for (const m of messages) {
    for (const p of m.parts) {
      if (!p.type.startsWith("tool-")) continue;
      const out = (p as { output?: unknown }).output;
      if (!out) continue;
      const json = JSON.stringify(out);
      for (const match of json.matchAll(/"id":(\d+)/g)) ids.add(Number(match[1]));
      for (const match of json.matchAll(/"evidence_ids":\[([\d,]*)\]/g))
        for (const n of match[1]!.split(",")) if (n) ids.add(Number(n));
    }
  }
  return ids;
}

/** Rewrite [log:ID] into verified / flagged inline markers. */
export function linkCitations(text: string, known: Set<number>): string {
  return text.replace(CITE_RE, (_, id) => (known.has(Number(id)) ? ` \`✓ log:${id}\`` : ` \`⚠ log:${id} unverified\``));
}

export function CitationSummary({ text, known }: { text: string; known: Set<number> }) {
  const ids = [...text.matchAll(CITE_RE)].map((m) => Number(m[1]));
  if (ids.length === 0) return null;
  const bad = ids.filter((i) => !known.has(i));
  return (
    <div
      className={cn(
        "mt-3 inline-flex items-center gap-1.5 rounded-md border px-2 py-1 font-mono text-[11px]",
        bad.length ? "border-destructive/50 text-destructive" : "border-success/40 text-success",
      )}
    >
      {bad.length ? <AlertTriangle className="size-3.5" /> : <CheckCircle2 className="size-3.5" />}
      {ids.length - bad.length}/{ids.length} citations verified against real evidence
      {bad.length > 0 && ` · ${bad.length} flagged as hallucinated`}
    </div>
  );
}

type Hyp = { title: string; target: string | null; namespace: string | null; score: number; explanation: string; suggested_action: string | null };

export function HypothesesCard({ output }: { output: unknown }) {
  const list = (output as { hypotheses?: Hyp[] })?.hypotheses ?? [];
  if (list.length === 0) return null;
  return (
    <div className="hud-panel rounded-lg border bg-card p-4">
      <div className="font-mono text-[10px] uppercase tracking-widest text-muted-foreground">Rule-ranked hypotheses</div>
      <ol className="mt-3 space-y-2">
        {list.slice(0, 5).map((h, i) => (
          <li key={i} className="flex items-start gap-3 text-sm">
            <span className="mt-0.5 w-10 shrink-0 font-mono text-xs text-primary">{h.score.toFixed(2)}</span>
            <div className="min-w-0">
              <div className="font-medium">
                {h.title}
                {h.target && <span className="ml-2 font-mono text-xs text-muted-foreground">{h.namespace}/{h.target}</span>}
              </div>
              <div className="text-xs text-muted-foreground">{h.explanation}</div>
            </div>
          </li>
        ))}
      </ol>
    </div>
  );
}

type RemInput = { action?: string; namespace?: string; target?: string; replicas?: number | null; rationale?: string };
type RemOutput = {
  status?: string;
  kubectl?: string | null;
  policy?: { allowed: boolean; checks: { name: string; passed: boolean; detail: string }[] };
  error?: string;
};

export function RemediationCard({
  input,
  output,
  state,
  onDecide,
}: {
  input: unknown;
  output: unknown;
  state: string;
  onDecide?: (approved: boolean) => void;
}) {
  const i = (input ?? {}) as RemInput;
  const o = (output ?? {}) as RemOutput;
  if (!i.action) return null;
  const blocked = o.status === "blocked_by_policy";
  return (
    <div className={cn("rounded-lg border p-4", blocked ? "border-destructive/50" : "border-primary/50 bg-card")}>
      <div className="flex items-center gap-2">
        {blocked ? <ShieldAlert className="size-4 text-destructive" /> : <ShieldCheck className="size-4 text-primary" />}
        <span className="font-mono text-sm">
          {i.action}({i.namespace}/{i.target}{i.action === "scale_replicas" ? `, replicas=${i.replicas}` : ""})
        </span>
      </div>
      {i.rationale && <p className="mt-2 text-sm text-muted-foreground">{i.rationale}</p>}

      {state === "approval-requested" && onDecide && (
        <div className="mt-4 flex items-center gap-2">
          <span className="mr-auto text-xs text-muted-foreground">Passed the policy gate. Approve to record a dry run.</span>
          <Button size="sm" variant="outline" onClick={() => onDecide(false)}>Reject</Button>
          <Button size="sm" onClick={() => onDecide(true)}>Approve</Button>
        </div>
      )}
      {state === "output-denied" && (
        <p className="mt-3 flex items-center gap-1.5 text-xs text-muted-foreground"><XCircle className="size-3.5" />Rejected by you. Nothing was recorded.</p>
      )}
      {o.policy && (
        <ul className="mt-3 space-y-1 font-mono text-[11px]">
          {o.policy.checks.map((c) => (
            <li key={c.name} className={c.passed ? "text-success" : "text-destructive"}>
              {c.passed ? "✓" : "✗"} {c.name} — {c.detail}
            </li>
          ))}
        </ul>
      )}
      {o.status === "approved_dry_run" && o.kubectl && (
        <div className="mt-3">
          <div className="text-xs text-muted-foreground">Approved · dry run recorded. Run manually when ready:</div>
          <pre className="mt-1 overflow-x-auto rounded-md bg-background p-2 font-mono text-xs">{o.kubectl}</pre>
        </div>
      )}
      {blocked && <p className="mt-2 text-xs text-destructive">Blocked by the policy gate — not offered for approval.</p>}
      {o.error && <p className="mt-2 text-xs text-destructive">{o.error}</p>}
    </div>
  );
}
