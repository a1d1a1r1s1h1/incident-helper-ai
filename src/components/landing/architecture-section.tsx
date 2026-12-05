import { Activity, ArrowDown, ArrowUp, Braces, MonitorCheck, Server } from "lucide-react";
import { Reveal } from "./reveal";
import { SectionHeading } from "./section-heading";

const layers = [
  { icon: Server, title: "Your cluster", text: "Kubernetes workloads, events and deploy history." },
  { icon: Activity, title: "Telemetry", text: "Prometheus metrics, Loki logs, Tempo traces and Kubernetes events." },
  {
    icon: Braces,
    title: "IncidentGPT backend",
    text: "A Python FastAPI service: incident watcher, context builder, correlation engine (deterministic rules), runbook retrieval (RAG on pgvector), language-model reasoning and a policy check.",
  },
  { icon: MonitorCheck, title: "Operator console", text: "This web app: evidence, diagnosis and approvals for a signed-in operator." },
] as const;

const principles = [
  { title: "Rules first, AI second", text: "Deterministic rules rank the hypotheses before the model reasons, so the diagnosis stays explainable." },
  { title: "Evidence or nothing", text: "Diagnoses carry the evidence they cite, shown next to the answer." },
  { title: "A person decides", text: "Actions come from a fixed catalogue, pass a policy check, and need a person's approval." },
] as const;

export function ArchitectureSection() {
  return (
    <section id="architecture" aria-labelledby="architecture-title" className="relative scroll-mt-24 py-20 sm:py-28">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <SectionHeading
          id="architecture-title"
          eyebrow="Architecture"
          title="Architecture at a glance"
          description="A simplified view. Rules rank first, the model reasons second, and a person decides last."
        />

        <div className="mt-12 grid gap-10 lg:grid-cols-[1.2fr_0.8fr] lg:items-start">
          <Reveal>
            <div className="rounded-xl border border-white/10 bg-white/[0.02] p-4 backdrop-blur-md sm:p-6">
              {layers.map((layer, index) => (
                <div key={layer.title}>
                  <article className="flex gap-4 rounded-lg border border-white/10 bg-background/70 p-5 sm:p-6">
                    <div className="grid size-11 shrink-0 place-items-center rounded-lg border border-primary/20 bg-primary/[0.06] text-primary">
                      <layer.icon className="size-5" strokeWidth={1.5} aria-hidden="true" />
                    </div>
                    <div>
                      <p className="font-mono text-[9px] uppercase tracking-[0.18em] text-primary">Layer {String(index + 1).padStart(2, "0")}</p>
                      <h3 className="mt-1 text-lg font-semibold text-foreground">{layer.title}</h3>
                      <p className="mt-2 text-sm leading-7 text-muted-foreground">{layer.text}</p>
                    </div>
                  </article>
                  {index < layers.length - 1 && (
                    <div className="flex h-10 flex-col items-center" aria-hidden="true">
                      <span className="landing-architecture-dash h-5 w-px" />
                      <ArrowDown className="size-4 text-primary" />
                    </div>
                  )}
                </div>
              ))}
              <div className="mt-5 flex items-center justify-center gap-2 border-t border-dashed border-primary/25 pt-5 font-mono text-[10px] uppercase tracking-[0.12em] text-primary">
                <ArrowUp className="size-4" aria-hidden="true" />
                <span>Approved action</span>
              </div>
            </div>
          </Reveal>

          <div className="grid gap-4">
            {principles.map((principle, index) => (
              <Reveal key={principle.title}>
                <article className="rounded-xl border border-white/10 bg-white/[0.03] p-6 backdrop-blur-md">
                  <p className="font-mono text-[10px] text-primary">0{index + 1}</p>
                  <h3 className="mt-3 text-lg font-semibold text-foreground">{principle.title}</h3>
                  <p className="mt-2 text-sm leading-7 text-muted-foreground">{principle.text}</p>
                </article>
              </Reveal>
            ))}
            <Reveal>
              <p className="pt-2 font-mono text-[10px] leading-5 text-muted-foreground">Simplified diagram. Not a deployment guide.</p>
            </Reveal>
          </div>
        </div>
      </div>
    </section>
  );
}
