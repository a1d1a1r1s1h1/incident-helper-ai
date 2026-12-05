import { useEffect, useRef, useState, type CSSProperties, type KeyboardEvent } from "react";
import { motion, useReducedMotion } from "motion/react";
import {
  BrainCircuit,
  GitMerge,
  Info,
  Layers,
  ListChecks,
  Play,
  Radar,
  ShieldCheck,
  UserCheck,
  type LucideIcon,
} from "lucide-react";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { Reveal } from "./reveal";
import { SectionHeading } from "./section-heading";

interface WorkflowNode {
  title: string;
  summary: string;
  detail: string;
  takesIn: string;
  produces: string;
  icon: LucideIcon;
}

const nodes: readonly WorkflowNode[] = [
  {
    title: "Detect",
    summary: "Open an incident when something looks wrong.",
    detail: "A watcher opens an incident when the cluster shows signs of trouble, and records which workload and pod are affected.",
    takesIn: "Cluster signals",
    produces: "An incident with its scope",
    icon: Radar,
  },
  {
    title: "Build Context",
    summary: "Gather the evidence around the incident.",
    detail: "Collects a time window of metrics, logs, traces, Kubernetes events and deploy history for the affected pod and its neighbours, and turns them into features.",
    takesIn: "Metrics, logs, traces, Kubernetes events, deploy history",
    produces: "A frozen evidence snapshot",
    icon: Layers,
  },
  {
    title: "Correlate",
    summary: "Score the likely causes with rules.",
    detail: "A deterministic correlation engine scores five failure classes from the features. If no class scores high enough it abstains instead of guessing.",
    takesIn: "Evidence features",
    produces: "Ranked hypotheses",
    icon: GitMerge,
  },
  {
    title: "Diagnose",
    summary: "Reason over the evidence, with citations.",
    detail: "A language model reasons over the same frozen evidence, the rules' hypotheses and retrieved runbook passages. It cites what it relied on, and it may confirm the rules, disagree, or abstain.",
    takesIn: "Hypotheses, evidence, runbook passages",
    produces: "A diagnosis with cited evidence",
    icon: BrainCircuit,
  },
  {
    title: "Recommend",
    summary: "Propose a remediation from a fixed catalogue.",
    detail: "The diagnosis maps to a proposed action from a closed catalogue, with a risk level.",
    takesIn: "The diagnosis",
    produces: "A remediation plan",
    icon: ListChecks,
  },
  {
    title: "Approve",
    summary: "A policy check, then a person decides.",
    detail: "The plan must pass a fail-closed policy check, and then a person approves or rejects it. Nothing is applied on its own.",
    takesIn: "The remediation plan",
    produces: "An approval decision",
    icon: UserCheck,
  },
  {
    title: "Remediate",
    summary: "Apply the approved action.",
    detail: "The approved action is applied to the cluster.",
    takesIn: "An approved plan",
    produces: "A changed workload",
    icon: Play,
  },
  {
    title: "Verify",
    summary: "Check whether the signal recovered.",
    detail: "The console checks whether the signal that triggered the incident recovered and whether new critical alerts appeared.",
    takesIn: "Post-action telemetry",
    produces: "A recorded outcome",
    icon: ShieldCheck,
  },
];

const nodePositions = [8, 144, 280, 416, 552, 688, 824, 960] as const;
const inputs = [
  { label: "Metrics", y: 8, path: "M112 26 C132 26 116 174 144 190" },
  { label: "Logs", y: 48, path: "M112 66 C138 66 118 176 144 190" },
  { label: "Traces", y: 88, path: "M112 106 C140 106 124 180 144 192" },
  { label: "Kubernetes events", y: 272, path: "M112 290 C138 290 118 226 144 214" },
  { label: "Deploy history", y: 312, path: "M112 330 C132 330 116 230 144 214" },
] as const;
const ragPath = "M477 68 C477 105 472 118 472 160";
const mainPaths = nodePositions.slice(0, -1).map((x, index) => `M${x + 112} 202 H${nodePositions[index + 1]}`);

const positionStyle = (x: number, y: number, width: number, height: number) => ({
  "--node-x": `${(x / 1100) * 100}%`,
  "--node-y": `${(y / 400) * 100}%`,
  "--node-w": `${(width / 1100) * 100}%`,
  "--node-h": `${(height / 400) * 100}%`,
}) as CSSProperties;

export function WorkflowSection() {
  const reducedMotion = useReducedMotion();
  const diagramRef = useRef<HTMLDivElement>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  const nodeRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const [selected, setSelected] = useState(0);
  const selectedNode = nodes[selected] ?? nodes[0]!;
  const showParticles = !reducedMotion;

  useEffect(() => {
    const svg = svgRef.current;
    if (!svg || reducedMotion || typeof svg.pauseAnimations !== "function" || typeof svg.unpauseAnimations !== "function") return;
    const syncPlayback = (visible: boolean) => {
      if (visible) svg.unpauseAnimations();
      else svg.pauseAnimations();
    };
    const rect = svg.getBoundingClientRect();
    syncPlayback(rect.bottom > 0 && rect.top < window.innerHeight);
    if (!("IntersectionObserver" in window)) {
      svg.pauseAnimations();
      return;
    }
    const observer = new IntersectionObserver(([entry]) => syncPlayback(Boolean(entry?.isIntersecting)));
    observer.observe(svg);
    return () => observer.disconnect();
  }, [reducedMotion]);

  const moveFocus = (event: KeyboardEvent<HTMLButtonElement>, index: number) => {
    if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
    event.preventDefault();
    const next = event.key === "ArrowRight" ? (index + 1) % nodes.length : (index - 1 + nodes.length) % nodes.length;
    nodeRefs.current[next]?.focus();
  };

  const connectorIsSelected = (index: number) => selected === index || selected === index + 1;

  return (
    <div className="relative py-20 sm:py-28">
      <div className="pointer-events-none absolute inset-x-0 top-1/3 h-96 bg-primary/[0.025] blur-[120px]" aria-hidden="true" />
      <div className="relative mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <SectionHeading
          id="workflow-title"
          eyebrow="Workflow"
          title="How an incident moves through IncidentGPT"
          description="Eight stages from first signal to verification. Select a stage to see what it does."
        />

        <Reveal className="mt-12">
          <div className="mb-5 flex items-start gap-2 font-mono text-[10px] leading-5 text-muted-foreground sm:text-xs">
            <Info className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden="true" />
            <span>Explanatory illustration of the pipeline stages. Not live data.</span>
          </div>

          <TooltipProvider delayDuration={200}>
            <div ref={diagramRef} className="relative rounded-xl border border-white/10 bg-white/[0.02] p-4 sm:p-6 lg:aspect-[1100/400] lg:p-0">
              <svg ref={svgRef} className="absolute inset-0 hidden h-full w-full lg:block" viewBox="0 0 1100 400" preserveAspectRatio="none" aria-hidden="true">
                <defs>
                  <marker id="workflow-arrow" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="5" markerHeight="5" orient="auto-start-reverse">
                    <path d="M0 0 L8 4 L0 8 Z" fill="var(--primary)" opacity="0.75" />
                  </marker>
                </defs>
                {mainPaths.map((path, index) => (
                  <motion.path
                    key={path}
                    d={path}
                    fill="none"
                    stroke={connectorIsSelected(index) ? "var(--primary)" : "var(--border)"}
                    strokeWidth={connectorIsSelected(index) ? 2 : 1.2}
                    markerEnd="url(#workflow-arrow)"
                    initial={reducedMotion ? false : { pathLength: 0, opacity: 0 }}
                    whileInView={{ pathLength: 1, opacity: 1 }}
                    viewport={{ once: true, amount: 0.15 }}
                    transition={{ duration: reducedMotion ? 0 : 0.55, delay: reducedMotion ? 0 : 0.35 + index * 0.08 }}
                  />
                ))}
                {inputs.map((input, index) => (
                  <motion.path
                    key={input.label}
                    d={input.path}
                    fill="none"
                    stroke={selected === 1 ? "var(--primary)" : "var(--border)"}
                    strokeWidth={selected === 1 ? 1.8 : 1}
                    markerEnd="url(#workflow-arrow)"
                    initial={reducedMotion ? false : { pathLength: 0, opacity: 0 }}
                    whileInView={{ pathLength: 1, opacity: 1 }}
                    viewport={{ once: true, amount: 0.15 }}
                    transition={{ duration: reducedMotion ? 0 : 0.6, delay: reducedMotion ? 0 : 0.25 + index * 0.06 }}
                  />
                ))}
                <motion.path
                  d={ragPath}
                  fill="none"
                  stroke={selected === 3 ? "var(--primary)" : "var(--border)"}
                  strokeWidth={selected === 3 ? 1.8 : 1}
                  markerEnd="url(#workflow-arrow)"
                  initial={reducedMotion ? false : { pathLength: 0, opacity: 0 }}
                  whileInView={{ pathLength: 1, opacity: 1 }}
                  viewport={{ once: true, amount: 0.15 }}
                  transition={{ duration: reducedMotion ? 0 : 0.6, delay: reducedMotion ? 0 : 0.55 }}
                />
                {showParticles && [...mainPaths, ...inputs.map((input) => input.path), ragPath].map((path, index) => (
                  <circle key={`particle-${path}`} r="3" fill="var(--primary)" opacity="0.85">
                    <animateMotion path={path} dur={`${4 + (index % 4)}s`} begin={`${index * 0.3}s`} repeatCount="indefinite" />
                  </circle>
                ))}
              </svg>

              {inputs.map((input) => (
                <div
                  key={`desktop-${input.label}`}
                  className={`landing-workflow-position absolute hidden items-center justify-center rounded-md border bg-background/80 px-2 text-center font-mono text-[10px] lg:flex ${selected === 1 ? "border-primary/50 text-primary" : "border-white/10 text-muted-foreground"}`}
                  style={positionStyle(0, input.y, 112, 36)}
                >
                  {input.label}
                </div>
              ))}
              <div
                className={`landing-workflow-position absolute hidden items-center justify-center rounded-md border bg-background/80 px-3 text-center font-mono text-[10px] lg:flex ${selected === 3 ? "border-primary/50 text-primary" : "border-white/10 text-muted-foreground"}`}
                style={positionStyle(382, 26, 190, 42)}
              >
                Runbook knowledge (RAG)
              </div>

              <div className="relative flex flex-col lg:contents">
                {nodes.map((node, index) => {
                  const isSelected = selected === index;
                  const isApproval = node.title === "Approve";
                  return (
                    <div key={node.title} className="contents">
                      {index === 1 && (
                        <div className="mb-4 flex flex-wrap gap-2 lg:hidden" aria-label="Context inputs">
                          {inputs.map((input) => (
                            <span key={`mobile-${input.label}`} className={`rounded-md border px-3 py-2 font-mono text-[10px] ${isSelected ? "border-primary/50 text-primary" : "border-white/10 text-muted-foreground"}`}>
                              {input.label}
                            </span>
                          ))}
                        </div>
                      )}
                      {index === 3 && (
                        <div className={`mb-4 self-start rounded-md border px-3 py-2 font-mono text-[10px] lg:hidden ${isSelected ? "border-primary/50 text-primary" : "border-white/10 text-muted-foreground"}`}>
                          Runbook knowledge (RAG)
                        </div>
                      )}
                      {index > 0 && <span className={`mx-auto mb-4 block h-6 w-px lg:hidden ${connectorIsSelected(index - 1) ? "bg-primary" : "bg-border"}`} aria-hidden="true" />}
                      <motion.div
                        className="landing-workflow-node"
                        style={positionStyle(nodePositions[index] ?? 0, 160, 112, 84)}
                        initial={reducedMotion ? false : { opacity: 0, scale: 0.92 }}
                        whileInView={{ opacity: 1, scale: 1 }}
                        viewport={{ once: true, amount: 0.15 }}
                        transition={{ duration: reducedMotion ? 0 : 0.4, delay: reducedMotion ? 0 : index * 0.1 }}
                      >
                        <Tooltip>
                          <TooltipTrigger asChild>
                            <button
                              ref={(element) => { nodeRefs.current[index] = element; }}
                              type="button"
                              data-workflow-node={index}
                              aria-pressed={isSelected}
                              className={`flex min-h-20 w-full items-center gap-3 rounded-lg border px-4 py-3 text-left backdrop-blur-md transition-[border-color,background-color,box-shadow] lg:h-full lg:min-h-0 lg:flex-col lg:justify-center lg:gap-1 lg:px-1.5 lg:py-2 lg:text-center ${isApproval ? isSelected ? "border-warning/70 bg-warning/[0.09] shadow-[0_0_24px_-12px_var(--warning)]" : "border-warning/35 bg-warning/[0.04]" : isSelected ? "border-primary/60 bg-primary/[0.08] shadow-glow" : "border-white/10 bg-white/[0.03] hover:border-primary/30"}`}
                              onClick={() => setSelected(index)}
                              onKeyDown={(event) => moveFocus(event, index)}
                            >
                              <node.icon className={`size-5 shrink-0 ${isApproval ? "text-warning" : "text-primary"}`} strokeWidth={1.5} aria-hidden="true" />
                              <span className={`font-mono text-[9px] ${isApproval ? "text-warning" : "text-muted-foreground"}`}>{String(index + 1).padStart(2, "0")}</span>
                              <span className="text-sm font-semibold text-foreground lg:text-[11px]">{node.title}</span>
                              {isApproval && <span className="ml-auto rounded-full border border-warning/30 px-2 py-0.5 font-mono text-[8px] text-warning lg:ml-0 lg:px-1.5">Human decision</span>}
                            </button>
                          </TooltipTrigger>
                          <TooltipContent side="top" className="max-w-64 border border-primary/20 bg-popover text-popover-foreground">
                            {node.summary}
                          </TooltipContent>
                        </Tooltip>
                      </motion.div>
                    </div>
                  );
                })}
              </div>
            </div>
          </TooltipProvider>

          <div aria-live="polite" className="mt-5 rounded-xl border border-primary/20 bg-white/[0.03] p-6 backdrop-blur-md sm:p-7">
            <div className="flex items-center gap-3">
              <selectedNode.icon className={`size-5 ${selectedNode.title === "Approve" ? "text-warning" : "text-primary"}`} aria-hidden="true" />
              <h3 className="text-xl font-semibold text-foreground">{selectedNode.title}</h3>
            </div>
            <p className="mt-3 max-w-4xl text-sm leading-7 text-muted-foreground sm:text-base">{selectedNode.detail}</p>
            <dl className="mt-5 grid gap-4 border-t border-white/10 pt-5 sm:grid-cols-2">
              <div>
                <dt className="font-mono text-[10px] uppercase tracking-[0.16em] text-primary">Takes in</dt>
                <dd className="mt-2 text-sm leading-6 text-foreground">{selectedNode.takesIn}</dd>
              </div>
              <div>
                <dt className="font-mono text-[10px] uppercase tracking-[0.16em] text-primary">Produces</dt>
                <dd className="mt-2 text-sm leading-6 text-foreground">{selectedNode.produces}</dd>
              </div>
            </dl>
          </div>
        </Reveal>
      </div>
    </div>
  );
}
