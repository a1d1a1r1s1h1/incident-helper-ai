import { Area, AreaChart, CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis, Legend } from "recharts";
import type { NetworkSeries, ResourceSeries, SeriesPoint } from "@/lib/incidentgpt/contracts";

const COLORS = ["var(--chart-1)", "var(--chart-2)", "var(--chart-3)", "var(--chart-4)", "var(--chart-5)"];
const tick = { fill: "var(--muted-foreground)", fontSize: 10, fontFamily: "var(--app-font-mono)" };
const hhmm = (t: string) => String(t).slice(11, 16);
const tooltipStyle = {
  contentStyle: { background: "var(--popover)", border: "1px solid var(--border)", borderRadius: 6, fontSize: 12 },
  labelStyle: { color: "var(--muted-foreground)", fontFamily: "var(--app-font-mono)" },
  labelFormatter: (t: unknown) => `${hhmm(String(t))} UTC`,
};

function Lines({ data, keys, unit, max, area }: { data: SeriesPoint[] | NetworkSeries["points"]; keys: string[]; unit: string; max?: number; area?: boolean }) {
  const C = area ? AreaChart : LineChart;
  return (
    <div className="h-44 w-full">
      <ResponsiveContainer>
        <C data={data} margin={{ top: 4, right: 8, left: -16, bottom: 0 }}>
          <CartesianGrid stroke="var(--border)" strokeDasharray="3 3" vertical={false} />
          <XAxis dataKey="t" tickFormatter={hhmm} tick={tick} tickLine={false} axisLine={false} minTickGap={24} />
          <YAxis tick={tick} tickLine={false} axisLine={false} domain={[0, max ?? "auto"]} unit={unit} width={52} />
          <Tooltip {...tooltipStyle} formatter={(v: number) => `${v}${unit}`} />
          <Legend wrapperStyle={{ fontSize: 11 }} iconType="plainline" />
          {keys.map((k, i) =>
            area ? (
              <Area key={k} dataKey={k} type="monotone" stroke={COLORS[i % 5]} fill={COLORS[i % 5]} fillOpacity={0.12} strokeWidth={1.5} isAnimationActive={false} />
            ) : (
              <Line key={k} dataKey={k} type="monotone" stroke={COLORS[i % 5]} strokeWidth={1.5} dot={false} isAnimationActive={false} />
            ),
          )}
        </C>
      </ResponsiveContainer>
    </div>
  );
}

export function ResourceChart({ series, label }: { series: ResourceSeries; label: string }) {
  const latest = series.cluster.at(-1)?.cluster;
  return (
    <div className="space-y-3">
      <div className="flex items-baseline justify-between">
        <span className="text-xs text-muted-foreground">{label} · average of nodes</span>
        <span className="font-mono text-lg tabular-nums">{latest ?? "—"}%</span>
      </div>
      <Lines data={series.cluster} keys={["cluster"]} unit="%" max={100} area />
      {series.nodes.length > 1 && (
        <>
          <div className="text-xs text-muted-foreground">By node</div>
          <Lines data={series.byNode} keys={series.nodes} unit="%" max={100} />
        </>
      )}
      {series.pressure.length > 0 && (
        <p className="rounded border border-warning/40 bg-warning/10 px-2 py-1 font-mono text-[11px] text-warning">
          pressure: {series.pressure.join(", ")}
        </p>
      )}
    </div>
  );
}

export function NetworkChart({ series }: { series: NetworkSeries }) {
  return (
    <div className="space-y-3">
      <div className="text-xs text-muted-foreground">Throughput (MB/s)</div>
      <Lines data={series.points} keys={["rx", "tx"]} unit="" area />
      <div className="text-xs text-muted-foreground">Errors (/s)</div>
      <Lines data={series.points} keys={["errors"]} unit="" />
    </div>
  );
}
