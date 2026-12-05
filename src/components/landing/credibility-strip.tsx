import { Boxes, FlaskConical, UserCheck, Waypoints } from "lucide-react";
import { Reveal } from "./reveal";

const credibilityItems = [
  {
    icon: FlaskConical,
    label: "72 pre-registered trials",
    description: "71 counted live trials; design fixed before the first run",
  },
  {
    icon: Waypoints,
    label: "Multi-signal correlation",
    description: "Metrics, logs, traces and Kubernetes events scored together",
  },
  {
    icon: Boxes,
    label: "Kubernetes-native",
    description: "Built around workloads and events in the cluster",
  },
  {
    icon: UserCheck,
    label: "Human in the loop",
    description: "Remediation is policy-checked, then approved by a person",
  },
] as const;

export function CredibilitySection() {
  return (
    <section aria-labelledby="credibility-title" className="relative mx-auto max-w-7xl px-4 pb-20 sm:px-6 sm:pb-28 lg:px-8">
      <h2 id="credibility-title" className="sr-only">Platform credibility</h2>
      <Reveal>
        <div className="grid grid-cols-2 overflow-hidden rounded-xl border border-white/10 bg-white/[0.03] backdrop-blur-md lg:grid-cols-4">
          {credibilityItems.map((item, index) => (
            <div
              key={item.label}
              className={`min-w-0 p-4 sm:p-6 ${index % 2 === 0 ? "border-r border-white/10" : ""} ${index < 2 ? "border-b border-white/10 lg:border-b-0" : ""} ${index === 1 ? "lg:border-r" : ""} ${index === 2 ? "lg:border-r" : ""}`}
            >
              <item.icon className="size-5 text-primary" strokeWidth={1.6} aria-hidden="true" />
              <h3 className="mt-4 font-mono text-[11px] font-semibold uppercase leading-relaxed tracking-[0.08em] text-foreground sm:text-xs">
                {item.label}
              </h3>
              <p className="mt-2 text-xs leading-relaxed text-muted-foreground sm:text-sm">{item.description}</p>
            </div>
          ))}
        </div>
      </Reveal>
    </section>
  );
}
