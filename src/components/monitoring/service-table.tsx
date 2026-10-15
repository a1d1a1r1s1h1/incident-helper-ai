import { HealthDot } from "./primitives";
import type { ServiceHealth } from "@/lib/incidentgpt/contracts";

export function ServiceTable({ services }: { services: ServiceHealth[] }) {
  return (
    <div className="-mx-4 overflow-x-auto">
      <table className="w-full min-w-[520px] text-sm">
        <thead className="font-mono text-[10px] uppercase tracking-wider text-muted-foreground">
          <tr className="text-left"><th className="px-4 py-2 font-normal">Service</th><th className="font-normal">Status</th><th className="text-right font-normal">Error rate</th><th className="text-right font-normal">p95</th><th className="px-4 text-right font-normal">Req/s</th></tr>
        </thead>
        <tbody className="divide-y">
          {services.map((s) => (
            <tr key={s.name}>
              <td className="px-4 py-2"><div>{s.name}</div><div className="font-mono text-[11px] text-muted-foreground">{s.namespace}</div></td>
              <td><HealthDot health={s.health} label /></td>
              <td className={`text-right font-mono tabular-nums ${s.errorRate > 5 ? "text-destructive" : ""}`}>{s.errorRate.toFixed(1)}%</td>
              <td className="text-right font-mono tabular-nums">{s.p95Ms} ms</td>
              <td className="px-4 text-right font-mono tabular-nums">{s.rps}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
