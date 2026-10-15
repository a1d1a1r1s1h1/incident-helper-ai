import type { ReactNode } from "react";
import { Badge } from "@/components/ui/badge";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { formatScore, formatUtc, formatValue } from "@/lib/incidentgpt/format";
import type { IncidentDetail, IncidentEvent } from "@/lib/incidentgpt/schemas";

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="space-y-3">
      <h3 className="font-mono text-[11px] uppercase tracking-widest text-muted-foreground">
        {title}
      </h3>
      {children}
    </section>
  );
}

function Fact({ label, value }: { label: string; value: string | null | undefined }) {
  if (!value) return null;
  return (
    <div>
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="font-mono text-sm">{value}</dd>
    </div>
  );
}

/**
 * One incident in full. Presentational: plain props, no fetching, so it can be
 * restyled freely.
 *
 * Honesty rules the wording follows: an old open incident is "aged out" (nothing in
 * the pipeline verifies it was fixed); an abstention says it did not name a cause;
 * the diagnosis is rules-based because the live pipeline runs no LLM; every
 * evidence value shows where it came from.
 */
export function IncidentDetailView({
  incident,
  events,
}: {
  incident: IncidentDetail;
  events?: IncidentEvent[];
}) {
  const { summary, scope, correlation, evidence, narrative, snapshot } = incident;
  const nothingBuilt = !correlation && evidence.length === 0;
  const window = incident.evidence_pointers?.["window"] as
    { start?: string; end?: string } | undefined;

  return (
    <div className="space-y-8">
      <header>
        <div className="flex flex-wrap items-center gap-2">
          <h1 className="text-2xl font-bold">{summary.workload ?? summary.fingerprint}</h1>
          {summary.state === "active" ? (
            <Badge className="bg-success/20 text-success hover:bg-success/20">Active</Badge>
          ) : (
            <Badge variant="outline">Past{summary.aged_out ? " · aged out" : ""}</Badge>
          )}
          <Badge variant="secondary" className="font-mono">
            {summary.pipeline_stage}
          </Badge>
        </div>
        <p className="mt-1 font-mono text-xs text-muted-foreground">{summary.fingerprint}</p>
        <p className="mt-1 text-xs text-muted-foreground">
          Detected {formatUtc(summary.detected_at)}
          {summary.signal_count > 1
            ? ` · ${summary.signal_count} signals collapsed into this incident`
            : ""}
        </p>
        {summary.aged_out && (
          <p className="mt-1 text-xs text-muted-foreground">
            It is no longer recent, but no stage of the pipeline has verified that it was fixed.
          </p>
        )}
      </header>

      <Section title="What happened">
        <h2 className="text-lg font-semibold">{narrative.headline}</h2>
        <p>{narrative.verdict.summary}</p>
        {narrative.verdict.next_step && (
          <p className="text-sm text-muted-foreground">{narrative.verdict.next_step}</p>
        )}
        <p className="text-xs text-muted-foreground">
          Rules-based diagnosis — the live pipeline does not use an LLM.
        </p>
        {narrative.findings.length > 0 && (
          <ul aria-label="Findings" className="list-disc space-y-1 pl-5 text-sm">
            {narrative.findings.map((line) => (
              <li key={line}>{line}</li>
            ))}
          </ul>
        )}
        {narrative.contradictions.length > 0 && (
          <div>
            <p className="text-sm font-medium">Evidence that argues against this</p>
            <ul
              aria-label="Evidence against"
              className="list-disc space-y-1 pl-5 text-sm text-warning"
            >
              {narrative.contradictions.map((line) => (
                <li key={line}>{line}</li>
              ))}
            </ul>
          </div>
        )}
      </Section>

      {scope && (
        <Section title="Scope">
          <dl className="grid grid-cols-2 gap-x-6 gap-y-3 sm:grid-cols-3">
            <Fact label="Pod" value={scope.pod} />
            <Fact label="Node" value={scope.node} />
            <Fact label="Namespace" value={scope.namespace} />
            <Fact label="Deployment" value={scope.deployment} />
            <Fact label="Upstream" value={scope.upstream_services.join(", ")} />
            <Fact label="Downstream" value={scope.downstream_services.join(", ")} />
          </dl>
        </Section>
      )}

      {nothingBuilt && (
        <p className="text-sm text-muted-foreground">
          Evidence has not been built yet for this incident.
        </p>
      )}

      {correlation && correlation.hypotheses.length > 0 && (
        <Section title="Ranked hypotheses">
          <ol aria-label="Ranked hypotheses" className="space-y-2">
            {correlation.hypotheses.map((hypothesis) => (
              <li key={hypothesis.category} className="rounded-md border p-3">
                <div className="flex items-baseline justify-between gap-4">
                  <span className="font-medium">{hypothesis.category}</span>
                  <span className="font-mono">{formatScore(hypothesis.hypothesis_score)}</span>
                </div>
                <p className="mt-1 font-mono text-xs text-muted-foreground">
                  {hypothesis.signals.length > 0
                    ? hypothesis.signals
                        .map(
                          (s) =>
                            `${s.name} ×${s.activation.toFixed(2)} → +${s.contribution.toFixed(2)}`,
                        )
                        .join(" · ")
                    : "no signals fired"}
                </p>
              </li>
            ))}
          </ol>
          {correlation.abstain_threshold !== null && (
            <p className="text-xs text-muted-foreground">
              Naming a cause needs a score of at least {correlation.abstain_threshold}. A score is a
              weighted sum of the signals shown, not a calibrated probability.
            </p>
          )}
        </Section>
      )}

      {evidence.length > 0 && (
        <Section title="Evidence">
          {window?.start && window?.end && (
            <p className="text-xs text-muted-foreground">
              Evidence window {formatUtc(window.start)} → {formatUtc(window.end)}
            </p>
          )}
          <Table aria-label="Evidence">
            <TableHeader>
              <TableRow>
                <TableHead>Feature</TableHead>
                <TableHead>Value</TableHead>
                <TableHead>Sources</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {evidence.map((feature) => (
                <TableRow key={feature.feature}>
                  <TableCell className="font-mono text-xs">{feature.feature}</TableCell>
                  <TableCell className="font-mono text-xs">
                    {formatValue(feature.value)}
                    {feature.detail && (
                      <div className="text-muted-foreground">{JSON.stringify(feature.detail)}</div>
                    )}
                  </TableCell>
                  <TableCell className="space-x-2 font-mono text-xs text-muted-foreground">
                    {feature.evidence_refs.length > 0
                      ? feature.evidence_refs.map((ref) => <code key={ref}>{ref}</code>)
                      : "no sources"}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </Section>
      )}

      <Section title="Frozen evidence snapshot">
        {snapshot ? (
          <dl className="space-y-2 text-sm">
            <div>
              <dt className="text-xs text-muted-foreground">Snapshot id</dt>
              <dd>
                <code className="break-all font-mono text-xs">{snapshot.evidence_snapshot_id}</code>
              </dd>
            </div>
            {snapshot.snapshot_hash && (
              <div>
                <dt className="text-xs text-muted-foreground">SHA-256 of its contents</dt>
                <dd>
                  <code className="break-all font-mono text-xs">{snapshot.snapshot_hash}</code>
                </dd>
              </div>
            )}
          </dl>
        ) : (
          <p className="text-sm text-muted-foreground">
            No snapshot has been frozen for this incident yet.
          </p>
        )}
      </Section>

      {events && events.length > 0 && (
        <Section title="Timeline">
          <ol aria-label="Timeline" className="space-y-1 font-mono text-xs">
            {events.map((event) => (
              <li key={event.event_id} className="flex gap-3">
                <span className="text-muted-foreground">{formatUtc(event.occurred_at)}</span>
                <span>{event.event_type}</span>
              </li>
            ))}
          </ol>
        </Section>
      )}
    </div>
  );
}
