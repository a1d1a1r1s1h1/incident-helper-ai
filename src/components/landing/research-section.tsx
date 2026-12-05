import { motion, useReducedMotion } from "motion/react";
import { CalendarClock, FileWarning, FlaskConical, Layers3, Network, Split } from "lucide-react";
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion";
import {
  DEVELOPMENT_CHIP,
  DEVELOPMENT_CONCLUSION,
  DEVELOPMENT_DESCRIPTION,
  DEVELOPMENT_RESULTS,
  DEVELOPMENT_TITLE,
  ENGINEERED_FOOTNOTE,
  ENGINEERED_STATS,
  FAILURE_CLASS_MISS,
  FAILURE_CLASS_RESULTS,
  HELD_OUT_CHIP,
  HELD_OUT_COUNTS,
  HELD_OUT_DESIGN,
  HELD_OUT_EXCLUSIONS,
  HELD_OUT_RESULTS,
  HELD_OUT_TITLE,
  LIMITATIONS,
  METHODOLOGY,
  OUTSIDE_SCOPE,
  RESEARCH_INTRO,
  RESEARCH_SOURCES,
  SUPPORTED_FINDINGS,
  type DevelopmentResult,
  type HeldOutValue,
} from "./research-data";
import { Reveal } from "./reveal";
import { SectionHeading } from "./section-heading";

function IntervalWhisker({ low, high, className = "" }: { low: number; high: number; className?: string }) {
  return (
    <span
      aria-hidden="true"
      className={`pointer-events-none absolute top-1/2 h-3 -translate-y-1/2 border-x border-foreground/70 ${className}`}
      style={{ left: `${low}%`, width: `${high - low}%` }}
    >
      <span className="absolute left-0 right-0 top-1/2 h-px -translate-y-1/2 bg-foreground/70" />
    </span>
  );
}

function DevelopmentBar({ result }: { result: DevelopmentResult }) {
  const reducedMotion = useReducedMotion();

  return (
    <div role="group" aria-label={result.ariaLabel} className="border-t border-white/10 py-5 first:border-t-0 first:pt-0 last:pb-0">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <p className="text-sm font-medium text-foreground">{result.label}</p>
        <p className="font-mono text-xs text-muted-foreground">
          {result.count} of {result.total}
        </p>
      </div>
      <div className="mt-3 flex items-center gap-3">
        <div className="relative h-3 min-w-0 flex-1 rounded-full bg-white/[0.06]">
          {reducedMotion ? (
            <div
              data-development-bar={result.label}
              className="absolute inset-y-0 left-0 rounded-full bg-primary/45"
              style={{ width: `${result.percent}%` }}
            />
          ) : (
            <motion.div
              data-development-bar={result.label}
              className="absolute inset-y-0 left-0 rounded-full bg-primary/45"
              initial={{ width: 0 }}
              whileInView={{ width: `${result.percent}%` }}
              viewport={{ once: true, amount: 0.6 }}
              transition={{ duration: 0.8, ease: "easeOut" }}
            />
          )}
          <IntervalWhisker low={result.intervalLow} high={result.intervalHigh} />
        </div>
        <span className="w-14 shrink-0 text-right font-mono text-sm font-semibold text-foreground">{result.percentLabel}</span>
      </div>
      <p className="mt-2 font-mono text-[10px] leading-5 text-muted-foreground">
        95% Wilson interval: {result.intervalLow} to {result.intervalHigh}
      </p>
    </div>
  );
}

function ResultCell({ label, value }: { label: string; value: HeldOutValue }) {
  return (
    <td
      role="cell"
      data-label={label}
      className="block min-w-0 border-t border-white/10 p-4 align-top before:mb-2 before:block before:font-mono before:text-[10px] before:font-medium before:uppercase before:tracking-[0.12em] before:text-muted-foreground before:content-[attr(data-label)] sm:p-5 md:table-cell md:min-w-52 md:border-t-0 md:before:content-none"
    >
      <p className="text-sm font-semibold text-foreground">
        {value.fraction}
        {value.percentLabel ? <span className="font-normal text-muted-foreground"> ({value.percentLabel})</span> : null}
      </p>
      <p className="mt-2 font-mono text-[10px] leading-5 text-muted-foreground">
        95% Wilson interval: {value.intervalLow} to {value.intervalHigh}
      </p>
      <div className="relative mt-3 h-3 w-full max-w-44 rounded-full bg-white/[0.06]">
        <IntervalWhisker low={value.intervalLow} high={value.intervalHigh} />
      </div>
    </td>
  );
}

const limitationIcons = [FlaskConical, Layers3, CalendarClock, Split, Network, FileWarning] as const;

export function ResearchSection() {
  return (
    <div className="py-20 sm:py-28">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <SectionHeading
          id="research-title"
          eyebrow="Research"
          title="Engineered. Tested. Evaluated."
          description={RESEARCH_INTRO}
        />

        <Reveal className="mt-12">
          <section aria-labelledby="engineered-title">
            <h3 id="engineered-title" className="text-xl font-semibold text-foreground">Engineered</h3>
            <div className="mt-5 grid gap-4 sm:grid-cols-3">
              {ENGINEERED_STATS.map((stat) => (
                <div key={stat.label} className="rounded-xl border border-white/10 bg-white/[0.025] p-6 backdrop-blur-md">
                  <p className="landing-display text-4xl font-semibold tracking-tight text-foreground">{stat.value}</p>
                  <p className="mt-3 font-mono text-[11px] leading-5 text-muted-foreground">{stat.label}</p>
                </div>
              ))}
            </div>
            <p className="mt-4 font-mono text-[10px] leading-5 text-muted-foreground">{ENGINEERED_FOOTNOTE}</p>
          </section>
        </Reveal>

        <Reveal className="mt-10">
          <article aria-labelledby="development-title" className="rounded-2xl border border-white/10 bg-white/[0.025] p-5 backdrop-blur-md sm:p-8">
            <p className="inline-flex max-w-full rounded-full border border-warning/35 bg-warning/10 px-3 py-1.5 font-mono text-[9px] leading-4 text-warning sm:text-[10px]">
              {DEVELOPMENT_CHIP}
            </p>
            <h3 id="development-title" className="mt-5 text-2xl font-semibold tracking-tight text-foreground">{DEVELOPMENT_TITLE}</h3>
            <p className="mt-4 max-w-4xl text-sm leading-7 text-muted-foreground">{DEVELOPMENT_DESCRIPTION}</p>
            <div className="mt-8 grid gap-8 lg:grid-cols-[1.35fr_0.65fr] lg:items-center">
              <div className="rounded-xl border border-white/10 bg-background/50 p-5 sm:p-6">
                {DEVELOPMENT_RESULTS.map((result) => <DevelopmentBar key={result.label} result={result} />)}
              </div>
              <p className="border-l-2 border-warning/50 pl-5 text-sm leading-7 text-foreground">{DEVELOPMENT_CONCLUSION}</p>
            </div>
          </article>
        </Reveal>

        <Reveal className="mt-10">
          <article aria-labelledby="held-out-title" className="landing-film-glow rounded-2xl border border-primary/40 bg-primary/[0.025] p-5 backdrop-blur-md sm:p-8">
            <p className="inline-flex max-w-full rounded-full border border-primary/35 bg-primary/10 px-3 py-1.5 font-mono text-[9px] leading-4 text-primary sm:text-[10px]">
              {HELD_OUT_CHIP}
            </p>
            <h3 id="held-out-title" className="mt-5 text-2xl font-semibold tracking-tight text-foreground">{HELD_OUT_TITLE}</h3>
            <p className="mt-4 max-w-5xl text-sm leading-7 text-muted-foreground">{HELD_OUT_DESIGN}</p>

            <div data-testid="held-out-counts" className="mt-8 grid grid-cols-2 gap-3 sm:grid-cols-4">
              {HELD_OUT_COUNTS.map((stat) => (
                <div key={stat.label} className="rounded-xl border border-primary/15 bg-background/55 p-4 sm:p-5">
                  <p className="landing-display text-3xl font-semibold text-foreground">{stat.value}</p>
                  <p className="mt-2 font-mono text-[10px] leading-5 text-muted-foreground">{stat.label}</p>
                </div>
              ))}
            </div>
            <p className="mt-5 text-sm leading-7 text-muted-foreground">{HELD_OUT_EXCLUSIONS}</p>

            <div className="mt-8 rounded-xl border border-primary/15 bg-background/55 md:overflow-x-auto">
              <table role="table" aria-label="Held-out results, 71 counted trials" className="block w-full min-w-0 border-collapse text-left md:table md:min-w-[780px]">
                <caption className="block px-4 pb-4 pt-4 text-sm font-medium text-foreground sm:px-5 md:table-caption md:pb-2">Held-out results, 71 counted trials</caption>
                <thead role="rowgroup" className="max-md:sr-only">
                  <tr role="row" className="border-b border-primary/15">
                    <th role="columnheader" scope="col" className="p-4 font-mono text-[10px] font-medium uppercase tracking-[0.12em] text-muted-foreground sm:p-5">Question</th>
                    <th role="columnheader" scope="col" className="p-4 font-mono text-[10px] font-medium uppercase tracking-[0.12em] text-muted-foreground sm:p-5">Full pipeline</th>
                    <th role="columnheader" scope="col" className="p-4 font-mono text-[10px] font-medium uppercase tracking-[0.12em] text-muted-foreground sm:p-5">Rules engine alone</th>
                  </tr>
                </thead>
                <tbody role="rowgroup" className="block md:table-row-group">
                  {HELD_OUT_RESULTS.map((row) => (
                    <tr role="row" key={row.question} className="block border-b border-white/10 last:border-b-0 md:table-row">
                      <th role="rowheader" scope="row" className="block min-w-0 p-4 align-top text-base font-semibold leading-6 text-foreground sm:p-5 md:table-cell md:min-w-72 md:text-sm md:font-normal">{row.question}</th>
                      <ResultCell label="Full pipeline" value={row.fullPipeline} />
                      <ResultCell label="Rules engine alone" value={row.rulesOnly} />
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="mt-8 grid gap-4 lg:grid-cols-2">
              <section className="rounded-xl border border-white/10 bg-white/[0.025] p-5 sm:p-6" aria-labelledby="supported-title">
                <p id="supported-title" className="text-base font-semibold text-foreground">What the data supports</p>
                <ul className="mt-4 space-y-3">
                  {SUPPORTED_FINDINGS.map((finding) => (
                    <li key={finding} className="flex gap-3 text-sm leading-7 text-muted-foreground">
                      <span className="mt-3 size-1 shrink-0 rounded-full bg-primary" aria-hidden="true" />
                      <span>{finding}</span>
                    </li>
                  ))}
                </ul>
              </section>
              <section className="rounded-xl border border-white/10 bg-white/[0.025] p-5 sm:p-6" aria-labelledby="outside-scope-title">
                <p id="outside-scope-title" className="text-base font-semibold text-foreground">What these numbers do not cover</p>
                <p className="mt-4 text-sm leading-7 text-muted-foreground">{OUTSIDE_SCOPE}</p>
              </section>
            </div>

            <Accordion type="single" collapsible className="mt-8 rounded-xl border border-white/10 bg-background/45 px-5">
              <AccordionItem value="failure-classes" className="border-b-0">
                <AccordionTrigger className="min-h-11 gap-4 py-4 text-sm text-foreground hover:no-underline">
                  Results by failure class (full pipeline, known faults)
                </AccordionTrigger>
                <AccordionContent>
                  <dl className="grid gap-3 sm:grid-cols-2">
                    {FAILURE_CLASS_RESULTS.map((result) => (
                      <div key={result.label} className="flex items-center justify-between gap-4 rounded-lg border border-white/10 px-4 py-3">
                        <dt className="text-sm capitalize text-muted-foreground">{result.label}</dt>
                        <dd className="font-mono text-sm text-foreground">{result.result}</dd>
                      </div>
                    ))}
                  </dl>
                  <p className="mt-5 text-sm leading-7 text-muted-foreground">{FAILURE_CLASS_MISS}</p>
                </AccordionContent>
              </AccordionItem>
            </Accordion>
          </article>
        </Reveal>

        <Reveal className="mt-10">
          <section aria-labelledby="methodology-title" className="rounded-2xl border border-white/10 bg-white/[0.02] p-5 backdrop-blur-md sm:p-8">
            <h3 id="methodology-title" className="text-xl font-semibold text-foreground">Methodology</h3>
            <Accordion type="single" collapsible className="mt-4">
              {METHODOLOGY.map((item, index) => (
                <AccordionItem key={item.title} value={`method-${index}`}>
                  <AccordionTrigger className="min-h-11 gap-4 py-4 text-sm text-foreground hover:no-underline">{item.title}</AccordionTrigger>
                  <AccordionContent className="max-w-4xl pb-5 text-sm leading-7 text-muted-foreground">{item.body}</AccordionContent>
                </AccordionItem>
              ))}
            </Accordion>
          </section>
        </Reveal>

        <Reveal className="mt-10">
          <section aria-labelledby="limitations-title">
            <h3 id="limitations-title" className="text-xl font-semibold text-foreground">Limitations</h3>
            <div className="mt-5 grid gap-px overflow-hidden rounded-2xl border border-white/10 bg-white/10 md:grid-cols-2">
              {LIMITATIONS.map((limitation, index) => {
                const Icon = limitationIcons[index]!;
                return (
                  <div key={limitation} className="flex gap-4 bg-background p-5 sm:p-6">
                    <Icon className="mt-1 size-5 shrink-0 text-muted-foreground" strokeWidth={1.5} aria-hidden="true" />
                    <p className="text-sm leading-7 text-muted-foreground">{limitation}</p>
                  </div>
                );
              })}
            </div>
            <p className="mt-5 font-mono text-[10px] leading-5 text-muted-foreground">{RESEARCH_SOURCES}</p>
          </section>
        </Reveal>
      </div>
    </div>
  );
}
