import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import type { MetricSeries } from "@/lib/incidentgpt/contracts";
import { clock } from "./primitives";

const COLORS = ["var(--chart-1)", "var(--chart-4)", "var(--chart-2)", "var(--chart-3)"];

export function TimeSeriesChart({ series, height = 180 }: { series: MetricSeries[]; height?: number }) {
  const rows = series[0]?.points.map((p, i) => {
    const r: Record<string, number | string> = { t: p.t };
    for (const s of series) r[s.key] = s.points[i]?.v ?? 0;
    return r;
  }) ?? [];
  return (
    <div>
      <div className="mb-2 flex flex-wrap gap-3 text-xs text-muted-foreground">
        {series.map((s, i) => (
          <span key={s.key} className="inline-flex items-center gap-1.5">
            <span className="h-0.5 w-3 rounded" style={{ background: COLORS[i % COLORS.length] }} />
            {s.label} <span className="font-mono text-foreground">{s.points.at(-1)?.v}{s.unit}</span>
          </span>
        ))}
      </div>
      <ResponsiveContainer width="100%" height={height}>
        <AreaChart data={rows} margin={{ top: 4, right: 4, bottom: 0, left: -18 }}>
          <defs>
            {series.map((s, i) => (
              <linearGradient key={s.key} id={`g-${s.key}`} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor={COLORS[i % COLORS.length]} stopOpacity={0.3} />
                <stop offset="100%" stopColor={COLORS[i % COLORS.length]} stopOpacity={0} />
              </linearGradient>
            ))}
          </defs>
          <CartesianGrid stroke="var(--border)" strokeDasharray="2 4" vertical={false} />
          <XAxis dataKey="t" tickFormatter={clock} tick={{ fill: "var(--muted-foreground)", fontSize: 10 }} stroke="var(--border)" minTickGap={40} />
          <YAxis tick={{ fill: "var(--muted-foreground)", fontSize: 10 }} stroke="var(--border)" width={44} />
          <Tooltip
            contentStyle={{ background: "var(--popover)", border: "1px solid var(--border)", borderRadius: 6, fontSize: 12 }}
            labelFormatter={(l) => clock(String(l))}
          />
          {series.map((s, i) => (
            <Area key={s.key} type="monotone" dataKey={s.key} name={s.label} stroke={COLORS[i % COLORS.length]} strokeWidth={1.5} fill={`url(#g-${s.key})`} isAnimationActive={false} />
          ))}
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}

export function Sparkline({ series }: { series: MetricSeries }) {
  return (
    <ResponsiveContainer width="100%" height={36}>
      <AreaChart data={series.points} margin={{ top: 2, right: 0, bottom: 0, left: 0 }}>
        <Area type="monotone" dataKey="v" stroke="var(--chart-1)" fill="var(--chart-1)" fillOpacity={0.12} strokeWidth={1.25} isAnimationActive={false} />
      </AreaChart>
    </ResponsiveContainer>
  );
}
