import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { Pause, Play } from "lucide-react";
import approvalChain from "@/assets/landing/approval-chain.webp";
import consoleOverview from "@/assets/landing/console-overview.webp";
import ragDiagnosis from "@/assets/landing/rag-diagnosis.webp";
import telemetryCorrelation from "@/assets/landing/telemetry-correlation.webp";
import { Button } from "@/components/ui/button";
import { Reveal } from "./reveal";

const steps = [
  {
    title: "Detect",
    description: "The operations view shows cluster health and active incidents as the backend reports them.",
    image: consoleOverview,
    width: 1568,
    height: 600,
    alt: "IncidentGPT console, operations overview showing active incidents and recent pipeline activity",
  },
  {
    title: "Correlate",
    description: "Logs, traces and Kubernetes events are gathered for the affected pod, turned into features, and scored against five failure classes.",
    image: telemetryCorrelation,
    width: 1400,
    height: 470,
    alt: "Investigation graph: incident scope feeds logs, traces and Kubernetes events into the context builder and the correlation engine",
  },
  {
    title: "Diagnose",
    description: "Runbook passages and the rules' hypotheses go to the language model, which reasons over the same frozen evidence.",
    image: ragDiagnosis,
    width: 1460,
    height: 300,
    alt: "Investigation graph: hypotheses and retrieved runbook passages feed language model reasoning, then a diagnosis and a remediation plan",
  },
  {
    title: "Approve",
    description: "The proposed action passes a policy check, waits for a person to approve it, is applied, and is then verified.",
    image: approvalChain,
    width: 1330,
    height: 260,
    alt: "Investigation graph: policy check, human approval, execution and verification, each marked complete",
  },
] as const;

export function InvestigationWalkthrough() {
  const reducedMotion = useReducedMotion();
  const sectionRef = useRef<HTMLDivElement>(null);
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const [active, setActive] = useState(0);
  const [autoEnabled, setAutoEnabled] = useState(true);
  const [inView, setInView] = useState(false);
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const shouldAdvance = autoEnabled && !reducedMotion && inView && !hovered && !focused;
  const activeStep = steps[active] ?? steps[0]!;

  useEffect(() => {
    const section = sectionRef.current;
    if (!section) return;
    if (!("IntersectionObserver" in window)) {
      setInView(true);
      return;
    }
    const observer = new IntersectionObserver(([entry]) => setInView(Boolean(entry?.isIntersecting)));
    observer.observe(section);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (!shouldAdvance) return;
    const timer = window.setInterval(() => setActive((current) => (current + 1) % steps.length), 7000);
    return () => window.clearInterval(timer);
  }, [shouldAdvance]);

  const selectManually = (index: number) => {
    setActive(index);
    setAutoEnabled(false);
  };

  const navigateTabs = (event: KeyboardEvent<HTMLButtonElement>, index: number) => {
    let next: number | undefined;
    if (event.key === "ArrowRight" || event.key === "ArrowDown") next = (index + 1) % steps.length;
    if (event.key === "ArrowLeft" || event.key === "ArrowUp") next = (index - 1 + steps.length) % steps.length;
    if (event.key === "Home") next = 0;
    if (event.key === "End") next = steps.length - 1;
    if (next === undefined) return;
    event.preventDefault();
    selectManually(next);
    tabRefs.current[next]?.focus();
  };

  return (
    <Reveal className="mt-20 sm:mt-24">
      <div
        ref={sectionRef}
        onMouseEnter={() => setHovered(true)}
        onMouseLeave={() => setHovered(false)}
        onFocusCapture={() => setFocused(true)}
        onBlurCapture={(event) => {
          if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setFocused(false);
        }}
      >
        <div className="flex flex-col gap-5 sm:flex-row sm:items-end sm:justify-between">
          <div className="max-w-3xl">
            <h3 className="landing-display text-2xl font-semibold tracking-tight text-foreground sm:text-3xl">See a real investigation</h3>
            <p className="mt-3 font-mono text-[11px] leading-6 text-muted-foreground sm:text-xs">
              Real captures from the IncidentGPT console during evaluation runs on a test cluster. The faults were injected on purpose.
            </p>
          </div>
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="min-h-11 shrink-0 self-start border-white/10 bg-white/[0.03] sm:self-auto"
            aria-pressed={autoEnabled}
            onClick={() => setAutoEnabled((enabled) => !enabled)}
          >
            {autoEnabled ? <Pause aria-hidden="true" /> : <Play aria-hidden="true" />}
            {autoEnabled ? "Pause" : "Play"}
          </Button>
        </div>

        <div className="mt-8 grid items-start gap-6 lg:grid-cols-[40fr_60fr] lg:gap-8">
          <div
            id="investigation-panel"
            role="tabpanel"
            aria-labelledby={`investigation-tab-${active}`}
            className="order-1 overflow-hidden rounded-xl border border-primary/20 bg-background/80 shadow-glow lg:order-2"
          >
            <div className="flex h-11 items-center gap-2 border-b border-white/10 bg-white/[0.03] px-4">
              <span className="size-2.5 rounded-full bg-destructive/70" aria-hidden="true" />
              <span className="size-2.5 rounded-full bg-warning/70" aria-hidden="true" />
              <span className="size-2.5 rounded-full bg-success/70" aria-hidden="true" />
              <span className="ml-3 font-mono text-[10px] text-muted-foreground">incidentgpt · console</span>
            </div>
            <div className="relative aspect-[16/9] bg-black/40 p-2 sm:p-4">
              <AnimatePresence mode="wait" initial={false}>
                <motion.img
                  key={activeStep.title}
                  src={activeStep.image}
                  width={activeStep.width}
                  height={activeStep.height}
                  alt={activeStep.alt}
                  loading="lazy"
                  decoding="async"
                  className="h-full w-full object-contain"
                  initial={reducedMotion ? false : { opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={reducedMotion ? undefined : { opacity: 0 }}
                  transition={{ duration: reducedMotion ? 0 : 0.3 }}
                />
              </AnimatePresence>
            </div>
          </div>

          <div role="tablist" aria-label="Investigation stages" aria-orientation="vertical" className="order-2 grid gap-3 lg:order-1">
            {steps.map((step, index) => {
              const selected = active === index;
              return (
                <button
                  key={step.title}
                  ref={(node) => { tabRefs.current[index] = node; }}
                  id={`investigation-tab-${index}`}
                  type="button"
                  role="tab"
                  aria-selected={selected}
                  aria-controls="investigation-panel"
                  tabIndex={selected ? 0 : -1}
                  className={`relative min-h-28 overflow-hidden rounded-r-lg border-y border-r border-l-2 px-5 py-4 text-left transition-colors ${selected ? "border-y-primary/20 border-r-primary/20 border-l-primary bg-primary/[0.06]" : "border-y-white/10 border-r-white/10 border-l-white/10 bg-white/[0.02] hover:bg-white/[0.04]"}`}
                  onClick={() => selectManually(index)}
                  onKeyDown={(event) => navigateTabs(event, index)}
                >
                  <span className="flex items-center gap-3">
                    <span className={`font-mono text-[11px] ${selected ? "text-primary" : "text-muted-foreground"}`}>0{index + 1}</span>
                    <span className="text-base font-semibold text-foreground">{step.title}</span>
                  </span>
                  <span className="mt-2 block text-sm leading-6 text-muted-foreground">{step.description}</span>
                  {selected && (
                    <span
                      key={`${active}-${shouldAdvance}`}
                      className={`absolute inset-x-0 bottom-0 h-px origin-left bg-primary ${shouldAdvance ? "landing-tab-progress" : "scale-x-100"}`}
                      aria-hidden="true"
                    />
                  )}
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </Reveal>
  );
}
