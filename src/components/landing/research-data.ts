export const RESEARCH_AS_OF = "5 December 2026";
export const ENGINEERING_COUNT_AS_OF = "1 December 2026";
export const DESIGN_FIXED_AS_OF = "1 December 2026";

export const RESEARCH_INTRO =
  "A pre-registered live evaluation on a single test cluster, reported with its limits. On this set, the AI layer did not improve accuracy over the deterministic rules.";

export interface StatTile {
  value: string;
  label: string;
}

export const ENGINEERED_STATS: readonly StatTile[] = [
  { value: "1,814", label: "automated tests across three backend suites" },
  { value: "12", label: "architecture decision records" },
  { value: "111", label: "held-out trial attempts recorded, all kept" },
] as const;

export const ENGINEERED_FOOTNOTE = `Counts from the backend repository on ${ENGINEERING_COUNT_AS_OF}. Tests are those collected across the core, watcher and evaluation suites.`;

export interface DevelopmentResult {
  label: string;
  percent: number;
  percentLabel: string;
  count: number;
  total: number;
  intervalLow: number;
  intervalHigh: number;
  ariaLabel: string;
}

export const DEVELOPMENT_CHIP = "DEVELOPMENT SET · NOT HELD-OUT PERFORMANCE";
export const DEVELOPMENT_TITLE = "Offline replay of frozen evidence";
export const DEVELOPMENT_DESCRIPTION =
  "47 scored evidence snapshots from local trials, replayed offline against a local 7B model (qwen2.5:7b-instruct). This set was used while building the system, so it is not a held-out result.";

export const DEVELOPMENT_RESULTS: readonly DevelopmentResult[] = [
  {
    label: "LLM alone",
    percent: 17.0,
    percentLabel: "17.0%",
    count: 8,
    total: 47,
    intervalLow: 8.9,
    intervalHigh: 30.1,
    ariaLabel: "LLM alone: 17.0 percent, 8 of 47, 95 percent interval 8.9 to 30.1",
  },
  {
    label: "Rules + LLM",
    percent: 72.3,
    percentLabel: "72.3%",
    count: 34,
    total: 47,
    intervalLow: 58.2,
    intervalHigh: 83.1,
    ariaLabel: "Rules + LLM: 72.3 percent, 34 of 47, 95 percent interval 58.2 to 83.1",
  },
  {
    label: "Rules only",
    percent: 83.0,
    percentLabel: "83.0%",
    count: 39,
    total: 47,
    intervalLow: 69.9,
    intervalHigh: 91.1,
    ariaLabel: "Rules only: 83.0 percent, 39 of 47, 95 percent interval 69.9 to 91.1",
  },
] as const;

export const DEVELOPMENT_CONCLUSION =
  "Giving the model the rules' ranked hypotheses moved it from 17.0% to 72.3%. The rules alone scored highest on this set.";

export const HELD_OUT_CHIP = "HELD-OUT LIVE CAMPAIGN · PRE-REGISTERED";
export const HELD_OUT_TITLE = "Live fault injection on a test cluster";
export const HELD_OUT_DESIGN = `The design was fixed and tagged on ${DESIGN_FIXED_AS_OF}, before the first counted trial: 13 cells and 72 planned slots in a seeded shuffle. Faults were injected live with Chaos Mesh into a single-host Kubernetes (kind) cluster. 'Held-out' means new conditions (a service, size, duration or failure surface that no development trial used), not new failure classes.`;

export const HELD_OUT_COUNTS: readonly StatTile[] = [
  { value: "72", label: "planned slots" },
  { value: "71", label: "counted trials" },
  { value: "111", label: "attempts recorded" },
  { value: "40", label: "excluded" },
] as const;

export const HELD_OUT_EXCLUSIONS =
  "Exclusions: 36 trace-store race, 1 trace-store race plus a contaminated window, 1 contaminated window, 2 AI fallbacks (the AI step failed and the rules answered, so they are not AI trials). One slot (failed-deployment cell F1) was not re-run, so the campaign stands at 71 of 72.";

export interface HeldOutValue {
  fraction: string;
  percentLabel: string | null;
  intervalLow: number;
  intervalHigh: number;
}

export interface HeldOutResult {
  question: string;
  fullPipeline: HeldOutValue;
  rulesOnly: HeldOutValue;
}

export const HELD_OUT_RESULTS: readonly HeldOutResult[] = [
  {
    question: "Known faults (49 trials): did it name the injected failure class?",
    fullPipeline: { fraction: "48 of 49", percentLabel: "98.0%", intervalLow: 89.3, intervalHigh: 99.6 },
    rulesOnly: { fraction: "49 of 49", percentLabel: "100%", intervalLow: 92.7, intervalHigh: 100 },
  },
  {
    question: "Negative controls (14 trials): false positives",
    fullPipeline: { fraction: "3 of 14", percentLabel: "21.4%", intervalLow: 7.6, intervalHigh: 47.6 },
    rulesOnly: { fraction: "1 of 14", percentLabel: "7.1%", intervalLow: 1.3, intervalHigh: 31.5 },
  },
  {
    question: "Unknown fault, a DNS partition (8 trials): right label?",
    fullPipeline: { fraction: "0 of 8", percentLabel: null, intervalLow: 0, intervalHigh: 32.4 },
    rulesOnly: { fraction: "0 of 8", percentLabel: null, intervalLow: 0, intervalHigh: 32.4 },
  },
] as const;

export const SUPPORTED_FINDINGS = [
  "On the five known failure classes, under conditions no development trial used, the full pipeline named the injected class in 48 of 49 trials.",
  "The AI layer did not improve accuracy over the rules engine on this set. Where they differ it is one trial on known faults (rules right, AI wrong) and two on the controls (rules abstained, AI named a fault). Differences of one or two trials are inside the intervals: they show neither that the AI is better nor that it is worse.",
  "On the unknown fault, both the rules and the AI answered 'dependency outage' in all 8 trials; the AI never abstained and never proposed a new class. The 8 trials are repeats of one fault, so this is a result for one unknown fault, not a measure across unknown faults.",
  "Counting the excluded trials as well gives the same picture.",
] as const;

export const OUTSIDE_SCOPE =
  "The quality of the AI's explanations, whether its answers were grounded in the evidence and runbooks, and its remediation plans are not scored here. Nor do they say anything about production incidents.";

export interface FailureClassResult {
  label: string;
  result: string;
}

export const FAILURE_CLASS_RESULTS: readonly FailureClassResult[] = [
  { label: "cpu throttling", result: "10 of 10" },
  { label: "dependency outage", result: "10 of 10" },
  { label: "failed deployment", result: "9 of 9" },
  { label: "memory exhaustion", result: "9 of 10" },
  { label: "network latency", result: "10 of 10" },
  { label: "all known faults", result: "48 of 49" },
] as const;

export const FAILURE_CLASS_MISS =
  "The one miss was a memory-exhaustion trial. The rules ranked memory exhaustion first; the AI answered CPU throttling.";

export interface MethodologyItem {
  title: string;
  body: string;
}

export const METHODOLOGY: readonly MethodologyItem[] = [
  {
    title: "How a trial runs",
    body: "The harness injects the fault with Chaos Mesh (or injects nothing, for a control), waits for the watcher to open an incident, lets the worker diagnose it, freezes the evidence snapshot, scores the answer, removes the fault, then waits ten minutes so the previous fault leaves the next trial's window.",
  },
  {
    title: "How answers are scored",
    body: "A known-fault trial passes if the predicted class is one of the acceptable labels for the injected fault. A negative control passes if the system abstains; naming any fault is a false positive. For the unknown fault the acceptable labels are a DNS failure label; any other answer is recorded as a fail, which is a result, not a defect of the trial.",
  },
  {
    title: "How uncertainty is shown",
    body: "All intervals are 95% Wilson intervals. With 4 to 5 trials per cell, no single cell supports a claim on its own, so results are reported by class and overall. Every attempt, including excluded ones, is kept in the record.",
  },
] as const;

export const LIMITATIONS = [
  "Synthetic faults on one host. Faults are injected into a single-host test cluster with generated load. The results describe the evaluated failure classes under these conditions, not accuracy on real production incidents.",
  "Small numbers. Cells have 4 to 5 trials, the controls 14, and classes 9 or 10, so the intervals are wide.",
  "One slot short. The pre-registered design has 72 counted trials; this page reports 71.",
  "No ablation. Planned replays that would separate the model, retrieval and incident memory were not run, so this evaluation cannot say which component causes a difference between configurations.",
  "One unknown fault. The unknown-fault result comes from a single fault type.",
  "Disclosed apparatus issues. A trace-store race caused most exclusions, and the test cluster's payment pod was restarted twice to clear alerts. Both are disclosed in the project's results report.",
] as const;

export const RESEARCH_SOURCES = `Sources: the project's held-out results report (draft of ${RESEARCH_AS_OF}) and its offline replay write-up. Figures are computed from the stored trial records.`;
