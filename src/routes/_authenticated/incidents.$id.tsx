import { createFileRoute, Link } from "@tanstack/react-router";
import { ArrowLeft, Sparkles } from "lucide-react";
import { useIncidentView } from "@/lib/incidentgpt/source";
import { diagnosisNote } from "@/lib/incidentgpt/diagnosis";
import { formatUtc } from "@/lib/incidentgpt/format";
import {
  DemoBadge,
  LiveBadge,
  Panel,
  SeverityBadge,
  StatusBadge,
  Unavailable,
  relTime,
} from "@/components/monitoring/primitives";
import { IncidentMetrics } from "@/components/monitoring/incident-metrics";
import {
  EvidenceList,
  HypothesisCard,
  PipelineStepper,
  RemediationCard,
  Timeline,
  TopologyMap,
} from "@/components/monitoring/investigation";
import { AiDiagnosis, DiagnosisPill, SeenBeforePanel } from "@/components/monitoring/diagnosis";
import { PipelineGraphView } from "@/components/monitoring/pipeline-graph";
import { RemediationState } from "@/components/monitoring/remediation-state";
import { ConsoleActions } from "@/components/monitoring/console-actions";
import { ShadowReasoning } from "@/components/monitoring/shadow-reasoning";
import { ViewGate, pageHead } from "@/components/monitoring/view-gate";

export const Route = createFileRoute("/_authenticated/incidents/$id")({
  head: ({ params }) =>
    pageHead(
      `Incident ${params.id}`,
      "Incident investigation: diagnosis pipeline, timeline, evidence, hypotheses and remediation.",
    ),
  component: Investigation,
});

function Fact({ label, value }: { label: string; value: string | null | undefined }) {
  if (!value) return null;
  return (
    <div>
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="break-all font-mono text-xs">{value}</dd>
    </div>
  );
}

function Investigation() {
  const { id } = Route.useParams();
  const view = useIncidentView(id);
  const demo = view.status === "fixture";
  return (
    <div className="h-full overflow-y-auto">
      <div className="mx-auto max-w-7xl space-y-4 p-4 md:p-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <Link
            to="/incidents"
            className="inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground"
          >
            <ArrowLeft className="size-3.5" />
            Incidents
          </Link>
          {view.status === "live" && <LiveBadge fetchedAt={view.fetchedAt} />}
        </div>
        <ViewGate view={view}>
          {(d) => (
            <>
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <SeverityBadge severity={d.severity} />
                    <StatusBadge state={d.state} agedOut={d.agedOut} />
                    <span className="rounded bg-muted px-1.5 py-0.5 font-mono text-[10px] uppercase text-muted-foreground">
                      {d.stage}
                    </span>
                    {d.diagnosis && (
                      <DiagnosisPill
                        data-diagnosis-label
                        label={d.diagnosis.label}
                        source={d.diagnosis.source}
                      />
                    )}
                    <span className="font-mono text-xs text-muted-foreground">{d.id}</span>
                    {demo && <DemoBadge />}
                  </div>
                  <h1 className="mt-2 text-2xl font-semibold tracking-tight">{d.title}</h1>
                  <p className="mt-1 font-mono text-xs text-muted-foreground">
                    {[d.cluster, d.namespace, d.service].filter(Boolean).join(" · ") ||
                      "scope unknown"}{" "}
                    · started {formatUtc(d.startedAt)} ({relTime(d.startedAt)})
                    {d.signalCount > 1
                      ? ` · ${d.signalCount} signals collapsed into this incident`
                      : ""}
                  </p>
                  {d.agedOut && (
                    <p className="mt-1 text-xs text-muted-foreground">
                      No longer recent, but nothing in the pipeline verified that it was fixed.
                    </p>
                  )}
                </div>
              </div>

              <Panel title="Diagnosis pipeline" demo={demo}>
                <PipelineStepper stages={d.pipeline} />
              </Panel>

              <Panel title="Investigation graph" demo={demo}>
                <PipelineGraphView graph={d.graph} />
                <p className="mt-3 text-xs text-muted-foreground">
                  Where this incident got to in the backend's pipeline. Each stage shows only what
                  the backend recorded for it; stages the read-only API does not expose are marked
                  unavailable, never estimated.
                  {d.graph.nodes.some((node) => node.shadow)
                    ? " Dashed cards are shadow: an LLM run beside the pipeline, not part of the diagnosis."
                    : ""}
                </p>
              </Panel>

              <div className="grid gap-4 lg:grid-cols-3">
                <div className="space-y-4 lg:col-span-2">
                  {d.narrative && (
                    <Panel title="What happened">
                      <div className="space-y-2 text-sm">
                        <p className="text-base font-medium">{d.narrative.headline}</p>
                        <p>{d.narrative.verdictSummary}</p>
                        {d.narrative.nextStep && (
                          <p className="text-muted-foreground">{d.narrative.nextStep}</p>
                        )}
                        <p className="text-xs text-muted-foreground">
                          {diagnosisNote(d.diagnosis)}
                        </p>
                        {d.narrative.findings.length > 0 && (
                          <ul aria-label="Findings" className="list-disc space-y-1 pl-5">
                            {d.narrative.findings.map((line) => (
                              <li key={line}>{line}</li>
                            ))}
                          </ul>
                        )}
                        {d.narrative.contradictions.length > 0 && (
                          <div>
                            <p className="font-medium">Evidence that argues against this</p>
                            <ul
                              aria-label="Evidence against"
                              className="list-disc space-y-1 pl-5 text-warning"
                            >
                              {d.narrative.contradictions.map((line) => (
                                <li key={line}>{line}</li>
                              ))}
                            </ul>
                          </div>
                        )}
                      </div>
                    </Panel>
                  )}
                  <Panel title="Root-cause hypotheses" demo={demo}>
                    <div className="space-y-2">
                      {d.abstained && (
                        <p className="text-sm text-muted-foreground">
                          The backend abstained: no hypothesis reached the score needed to name a
                          cause.
                        </p>
                      )}
                      {d.hypotheses.length === 0 && (
                        <p className="text-sm text-muted-foreground">
                          Correlation has not produced any hypotheses for this incident yet.
                        </p>
                      )}
                      {[...d.hypotheses]
                        .sort((a, b) => b.score - a.score)
                        .map((h, i) => (
                          <HypothesisCard
                            key={h.id}
                            h={h}
                            rank={i + 1}
                            evidence={d.evidence.filter((e) => h.evidenceIds.includes(e.id))}
                          />
                        ))}
                      {d.hypotheses.length > 0 && (
                        <p className="text-xs text-muted-foreground">
                          {d.abstainThreshold !== null
                            ? `Naming a cause needs a score of at least ${d.abstainThreshold}. `
                            : ""}
                          A score is a weighted sum of the signals shown, not a calibrated
                          probability.
                        </p>
                      )}
                    </div>
                  </Panel>
                  <Panel title="AI explanation">
                    {d.diagnosis?.source === "ai" ? (
                      <AiDiagnosis diagnosis={d.diagnosis} />
                    ) : d.aiExplanation ? (
                      <p className="text-sm leading-relaxed">{d.aiExplanation}</p>
                    ) : d.shadow ? (
                      <ShadowReasoning shadow={d.shadow} />
                    ) : (
                      <p className="flex items-center gap-2 text-sm text-muted-foreground">
                        <Sparkles className="size-4" />
                        {d.diagnosis?.fallbackReason
                          ? `The AI did not decide this incident (${d.diagnosis.label}), and there is no AI run to show.`
                          : "No AI explanation supplied by the backend for this incident. The live pipeline is rules-based."}
                      </p>
                    )}
                  </Panel>
                  <Panel title="Evidence" demo={demo}>
                    {d.evidence.length > 0 ? (
                      <EvidenceList
                        items={d.evidence}
                        highlight={d.hypotheses.at(0)?.evidenceIds}
                      />
                    ) : (
                      <p className="text-sm text-muted-foreground">
                        Evidence has not been built yet for this incident.
                      </p>
                    )}
                  </Panel>
                  <Panel title="Metrics" demo={demo}>
                    {d.metrics ? (
                      <IncidentMetrics
                        series={d.metrics}
                        unavailable={d.metricsUnavailable}
                        fromPrometheus={!demo}
                      />
                    ) : (
                      <Unavailable
                        what="Metric time series"
                        note="They could not be loaded for this incident; the rest of the incident is shown."
                      />
                    )}
                  </Panel>
                  <Panel title="Dependency topology" demo={demo}>
                    {d.topology ? (
                      <div data-incident-topology className="space-y-2">
                        <TopologyMap graph={d.topology} />
                        {!demo && (
                          <p className="text-xs text-muted-foreground">
                            Built from the services the backend identified for this incident: its
                            upstream services call it, and it calls its downstream services. Health
                            is the infrastructure view's, and unknown where that view did not say.
                          </p>
                        )}
                      </div>
                    ) : (
                      <Unavailable
                        what="The dependency graph"
                        note="The incident has not been scoped yet, so there are no services to draw."
                      />
                    )}
                  </Panel>
                </div>
                <div className="space-y-4">
                  {d.seenBefore && <SeenBeforePanel seen={d.seenBefore} />}
                  {d.scope && (
                    <Panel title="Scope">
                      <dl className="grid grid-cols-2 gap-x-4 gap-y-3">
                        <Fact label="Namespace" value={d.scope.namespace} />
                        <Fact label="Deployment" value={d.scope.deployment} />
                        <Fact label="Pod" value={d.scope.pod} />
                        <Fact label="Node" value={d.scope.node} />
                        <Fact label="Upstream" value={d.scope.upstreamServices.join(", ")} />
                        <Fact label="Downstream" value={d.scope.downstreamServices.join(", ")} />
                      </dl>
                    </Panel>
                  )}
                  <Panel title="Timeline" demo={demo}>
                    {d.timeline === null ? (
                      <Unavailable
                        what="The event timeline"
                        note="It could not be loaded; the rest of the incident is shown."
                      />
                    ) : d.timeline.length === 0 ? (
                      <p className="text-sm text-muted-foreground">No events recorded.</p>
                    ) : (
                      <Timeline events={d.timeline} />
                    )}
                  </Panel>
                  {d.snapshot && (
                    <Panel title="Frozen evidence snapshot">
                      <dl className="space-y-2">
                        <Fact label="Snapshot id" value={d.snapshot.id} />
                        <Fact label="SHA-256 of its contents" value={d.snapshot.hash} />
                      </dl>
                    </Panel>
                  )}
                  <Panel title="Remediation" demo={demo}>
                    {d.remediations ? (
                      <div className="space-y-3">
                        {d.remediations.map((r) => (
                          <RemediationCard key={r.id} r={r} />
                        ))}
                      </div>
                    ) : d.remediationState ? (
                      <div className="space-y-3">
                        <RemediationState stages={d.remediationState} />
                        {!demo && <ConsoleActions incidentId={d.id} stages={d.remediationState} />}
                      </div>
                    ) : (
                      <Unavailable
                        what="Remediation proposals"
                        note="This backend does not report them. Approval and execution stay disabled until the secure backend approval workflow exists."
                      />
                    )}
                  </Panel>
                </div>
              </div>
            </>
          )}
        </ViewGate>
      </div>
    </div>
  );
}
