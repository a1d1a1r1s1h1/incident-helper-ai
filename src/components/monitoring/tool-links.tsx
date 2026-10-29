import { Activity, Flame, Zap } from "lucide-react";
import { cn } from "@/lib/utils";

/**
 * The three tools an operator reaches from the header: Grafana (metrics, logs, traces), Prometheus (queries,
 * alerts) and Chaos Mesh (fault injection experiments).
 *
 * They run on the demo laptop behind `kubectl port-forward`, at the same addresses the backend console's own
 * tool links use (`triage.GRAFANA_BASE` and `CHAOS_BASE` in the backend repo, docs/running-locally.md), so
 * they open only in a browser on that laptop: anywhere else the link goes nowhere, and each tooltip says so.
 * They are plain links to other tools. Nothing here reads the backend, holds a secret or acts on a cluster.
 */
export const TOOLS = [
  {
    name: "Grafana",
    href: "http://localhost:3000",
    hint: "Metrics, logs and traces",
    Icon: Activity,
  },
  {
    name: "Prometheus",
    href: "http://localhost:9090",
    hint: "Metric queries and alerts",
    Icon: Flame,
  },
  {
    name: "Chaos Mesh",
    href: "http://localhost:2333",
    hint: "Fault injection experiments",
    Icon: Zap,
  },
] as const;

export function ToolLinks({ className }: { className?: string }) {
  return (
    <nav aria-label="Tools" className={cn("flex items-center gap-1", className)}>
      {TOOLS.map(({ name, href, hint, Icon }) => (
        <a
          key={name}
          href={href}
          target="_blank"
          rel="noopener noreferrer"
          title={`${name}: ${hint}. Opens on this laptop (${href.replace("http://", "")}).`}
          className="inline-flex items-center gap-1.5 rounded border border-border px-1.5 py-1 font-mono text-[11px] uppercase tracking-wider text-muted-foreground hover:bg-accent hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <Icon className="size-3.5" aria-hidden />
          {/* Icon only below `lg`, but the name stays for a screen reader. */}
          <span className="sr-only lg:not-sr-only">{name}</span>
        </a>
      ))}
    </nav>
  );
}
