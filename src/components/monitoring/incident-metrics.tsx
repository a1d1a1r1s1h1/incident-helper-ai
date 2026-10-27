import type { MetricSeries } from "@/lib/incidentgpt/contracts";
import { TimeSeriesChart } from "./charts";

/**
 * An incident's own numbers. One chart per series, each on its own axis: the series differ in unit (a percent
 * of a limit, a count of replicas), and a shared axis would also pad a series that has fewer points with zeros,
 * which would be a number nobody measured. A series Prometheus could not give is listed, not drawn.
 */

// What each series is called when it is listed as unavailable (the chart's own label is longer).
const SHORT_LABEL: Record<string, string> = {
  memory_ratio: "Memory",
  cpu_usage_ratio: "CPU",
  cpu_throttled_pct: "CPU throttled",
  replicas_unavailable: "Replicas unavailable",
  container_restarts: "Container restarts",
};

export function IncidentMetrics({
  series,
  unavailable,
  fromPrometheus,
}: {
  series: MetricSeries[];
  unavailable: string[];
  /** True for live data. Demo data is not read from Prometheus, so it must not say it was. */
  fromPrometheus: boolean;
}) {
  return (
    <div data-incident-metrics className="space-y-3">
      {series.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          Prometheus had no data for this incident's pods or deployment, so there is nothing to
          draw.
        </p>
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {series.map((s) => (
            <div key={s.key} data-metric-chart>
              <TimeSeriesChart series={[s]} height={120} />
            </div>
          ))}
        </div>
      )}
      {unavailable.length > 0 && (
        <p className="text-xs text-warning">
          Not available: {unavailable.map((name) => SHORT_LABEL[name] ?? name).join(", ")}.
        </p>
      )}
      {fromPrometheus && (
        <p className="text-xs text-muted-foreground">
          Read from Prometheus for this incident's own pods and deployment, around its evidence
          window. Where several pods answered, the highest is drawn. Nothing is estimated: a series
          Prometheus could not give is listed, not drawn.
        </p>
      )}
    </div>
  );
}
