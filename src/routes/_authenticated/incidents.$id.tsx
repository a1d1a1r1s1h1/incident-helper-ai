import { createFileRoute, Link } from "@tanstack/react-router";
import { ArrowLeft, Sparkles } from "lucide-react";
import { fixtures } from "@/lib/incidentgpt/fixtures";
import { useViewData } from "@/lib/incidentgpt/data-mode";
import { DemoBadge, Panel, SeverityBadge, StatusBadge, clock, relTime } from "@/components/monitoring/primitives";
import { TimeSeriesChart } from "@/components/monitoring/charts";
import { EvidenceList, HypothesisCard, PipelineStepper, RemediationCard, Timeline, TopologyMap } from "@/components/monitoring/investigation";
import { ViewGate, pageHead } from "@/components/monitoring/view-gate";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";

export const Route = createFileRoute("/_authenticated/incidents/$id")({
  head: ({ params }) => pageHead(`Incident ${params.id}`, "Incident investigation: diagnosis pipeline, timeline, evidence, hypotheses and remediation."),
  component: Investigation,
});

function Investigation() {
  const { id } = Route.useParams();
  const view = useViewData(() => fixtures.incident(id));
  const demo = view.status === "fixture";
  return (
    <div className="h-full overflow-y-auto">
      <div className="mx-auto max-w-7xl space-y-4 p-4 md:p-6">
        <Link to="/incidents" className="inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground"><ArrowLeft className="size-3.5" />Incidents</Link>
        <ViewGate view={view}>
          {(d) => (
            <>
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <SeverityBadge severity={d.severity} /><StatusBadge status={d.status} />
                    <span className="font-mono text-xs text-muted-foreground">{d.id}</span>
                    {demo && <DemoBadge />}
                  </div>
                  <h1 className="mt-2 text-2xl font-semibold tracking-tight">{d.title}</h1>
                  <p className="mt-1 font-mono text-xs text-muted-foreground">{d.cluster}/{d.namespace} · {d.service} · started {clock(d.startedAt)} ({relTime(d.startedAt)})</p>
                </div>
              </div>

              <Panel title="Diagnosis pipeline" demo={demo}><PipelineStepper stages={d.pipeline} /></Panel>

              <div className="grid gap-4 lg:grid-cols-3">
                <div className="space-y-4 lg:col-span-2">
                  <Panel title="Root-cause hypotheses" demo={demo}>
                    <div className="space-y-2">
                      {[...d.hypotheses].sort((a, b) => b.confidence - a.confidence).map((h, i) => (
                        <HypothesisCard key={h.id} h={h} rank={i + 1} evidence={d.evidence.filter((e) => h.evidenceIds.includes(e.id))} />
                      ))}
                    </div>
                  </Panel>
                  <Panel title="AI explanation">
                    {d.aiExplanation ? <p className="text-sm leading-relaxed">{d.aiExplanation}</p> : (
                      <p className="flex items-center gap-2 text-sm text-muted-foreground"><Sparkles className="size-4" />No AI explanation supplied by the backend for this incident.</p>
                    )}
                  </Panel>
                  <Panel title="Correlated telemetry" demo={demo}>
                    <Tabs defaultValue="logs">
                      <TabsList><TabsTrigger value="logs">Logs</TabsTrigger><TabsTrigger value="metrics">Metrics</TabsTrigger><TabsTrigger value="traces">Traces</TabsTrigger><TabsTrigger value="events">K8s events</TabsTrigger></TabsList>
                      <TabsContent value="logs" className="mt-3"><EvidenceList items={d.evidence.filter((e) => e.source === "log")} /></TabsContent>
                      <TabsContent value="metrics" className="mt-3 space-y-3">
                        <TimeSeriesChart series={d.metrics} />
                        <EvidenceList items={d.evidence.filter((e) => e.source === "metric")} />
                      </TabsContent>
                      <TabsContent value="traces" className="mt-3"><EvidenceList items={d.evidence.filter((e) => e.source === "trace")} /></TabsContent>
                      <TabsContent value="events" className="mt-3"><EvidenceList items={d.evidence.filter((e) => e.source === "k8s_event")} /></TabsContent>
                    </Tabs>
                  </Panel>
                  <Panel title="Dependency topology" demo={demo}><TopologyMap graph={d.topology} /></Panel>
                </div>
                <div className="space-y-4">
                  <Panel title="Timeline" demo={demo}><Timeline events={d.timeline} /></Panel>
                  <Panel title="Remediation" demo={demo}>
                    <div className="space-y-3">{d.remediations.map((r) => <RemediationCard key={r.id} r={r} />)}</div>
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
