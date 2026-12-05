import { lazy } from "react";
import { Activity, BrainCircuit, Network, ShieldCheck } from "lucide-react";
import { LazySection } from "./lazy-section";
import { Reveal } from "./reveal";
import { SectionHeading } from "./section-heading";

const InvestigationWalkthrough = lazy(() =>
  import("./investigation-walkthrough").then((module) => ({ default: module.InvestigationWalkthrough })),
);

const capabilities = [
  {
    icon: Activity,
    title: "Real-time observability",
    text: "See cluster health, active incidents and pipeline activity in one operations view. When the backend has no data for something, the console says so instead of inventing a number.",
    iconClass: "group-hover:animate-pulse",
  },
  {
    icon: Network,
    title: "Intelligent telemetry correlation",
    text: "Metrics, logs, traces and Kubernetes events are scoped to the incident and scored together against five failure classes: memory exhaustion, CPU throttling, network latency, dependency outage and failed deployment.",
    iconClass: "group-hover:rotate-6",
  },
  {
    icon: BrainCircuit,
    title: "Evidence-grounded AI diagnosis",
    text: "A language model reasons over frozen evidence, the rules' ranked hypotheses and retrieved runbook passages, and cites what it relied on. It can disagree with the rules, or abstain.",
    iconClass: "group-hover:scale-110",
  },
  {
    icon: ShieldCheck,
    title: "Controlled remediation",
    text: "Proposed actions come from a fixed catalogue, pass a fail-closed policy check, and wait for a person's approval. After the action, the console checks whether the triggering signal recovered.",
    iconClass: "landing-icon-draw group-hover:[animation-play-state:running]",
  },
] as const;

export function PlatformSection() {
  return (
    <section id="platform" aria-labelledby="platform-title" className="relative scroll-mt-24 py-20 sm:py-28">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <SectionHeading
          id="platform-title"
          eyebrow="Platform"
          title="One workflow from telemetry to a human-approved action"
          description="Four capabilities, each grounded in what the system actually does."
        />

        <div className="mt-12 grid gap-4 md:grid-cols-2 lg:grid-cols-4">
          {capabilities.map((capability, index) => (
            <Reveal key={capability.title} className="h-full">
              <article className="landing-platform-card group relative h-full overflow-hidden rounded-xl border border-white/10 bg-white/[0.03] p-6 backdrop-blur-md transition-[transform,border-color,box-shadow] duration-300 hover:-translate-y-0.5 hover:border-primary/40 focus-within:-translate-y-0.5 focus-within:border-primary/40">
                <div className="relative grid size-12 place-items-center overflow-hidden rounded-lg border border-primary/20 bg-primary/[0.06] text-primary">
                  <capability.icon
                    className={`size-6 transition-transform duration-300 ${capability.iconClass}`}
                    strokeWidth={1.5}
                    aria-hidden="true"
                  />
                  {index === 2 && <span className="landing-icon-scan group-hover:[animation-play-state:running]" aria-hidden="true" />}
                </div>
                <h3 className="mt-6 text-lg font-semibold leading-7 text-foreground">{capability.title}</h3>
                <p className="mt-3 text-sm leading-7 text-muted-foreground">{capability.text}</p>
              </article>
            </Reveal>
          ))}
        </div>

        <LazySection placeholderHeight={760}>
          <InvestigationWalkthrough />
        </LazySection>
      </div>
    </section>
  );
}
