import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { z } from "zod";
import { insertLogs, type LogRecord } from "@/lib/server/ingest";

function sampleIncident(): LogRecord[] {
  const now = Date.now();
  const out: LogRecord[] = [];
  const at = (minAgo: number) => new Date(now - minAgo * 60_000).toISOString();
  const push = (m: number, ns: string, pod: string, c: string, level: string, message: string) =>
    out.push({ ts: at(m), namespace: ns, pod, container: c, level, message });

  for (let m = 30; m > 0; m -= 2) {
    push(m, "shop", "checkout-7d9f8c-x2k4p", "checkout", "info", `GET /healthz 200 ${3 + (m % 4)}ms`);
    push(m, "shop", "frontend-5b6c7-qq81z", "nginx", "info", `GET /cart 200 ${40 + m}ms`);
  }
  push(14, "shop", "payments-api-6c4d9-hk2lm", "payments", "info", "Deployed image payments-api:v2.14.0 (commit a91f3e2)");
  push(13, "shop", "payments-api-6c4d9-hk2lm", "payments", "warn", "HikariPool-1 - Connection is not available, request timed out after 30000ms");
  push(12, "shop", "payments-api-6c4d9-hk2lm", "payments", "warn", "GC overhead high: heap used 1.82GiB / 2GiB limit");
  for (let m = 11; m > 1; m--) {
    push(m, "shop", "payments-api-6c4d9-hk2lm", "payments", "error",
      "java.sql.SQLTransientConnectionException: HikariPool-1 - Connection is not available, request timed out after 30000ms");
    push(m, "shop", "checkout-7d9f8c-x2k4p", "checkout", "error",
      `POST /v1/charge -> payments-api:8080 failed: upstream timeout after 5000ms (order_id=ord_${9000 + m})`);
    push(m, "ingress-nginx", "ingress-nginx-controller-8fn2x", "controller", "error",
      `upstream timed out (110: Connection timed out) while reading response header from upstream, request: "POST /api/checkout", upstream: "http://10.4.2.17:8080"`);
  }
  push(10, "shop", "payments-api-6c4d9-hk2lm", "payments", "fatal", "java.lang.OutOfMemoryError: Java heap space at com.shop.payments.ReconcileJob.loadAll(ReconcileJob.java:88)");
  push(10, "kube-system", "kubelet-node-3", "kubelet", "warn", "Container payments in pod shop/payments-api-6c4d9-hk2lm was OOMKilled (exit code 137), restarting");
  push(7, "kube-system", "kubelet-node-3", "kubelet", "warn", "Back-off restarting failed container payments in pod shop/payments-api-6c4d9-hk2lm (CrashLoopBackOff)");
  push(4, "kube-system", "kubelet-node-3", "kubelet", "warn", "Back-off restarting failed container payments in pod shop/payments-api-6c4d9-hk2lm (CrashLoopBackOff)");
  push(9, "data", "postgres-0", "postgres", "warn", "FATAL: remaining connection slots are reserved for non-replication superuser connections");
  push(8, "data", "postgres-0", "postgres", "warn", "too many connections for role \"payments\" (max 100)");
  push(6, "shop", "payments-api-6c4d9-hk2lm", "payments", "info", "ReconcileJob started: loading 2,431,889 transactions into memory");
  push(3, "monitoring", "alertmanager-0", "alertmanager", "warn", "Firing: CheckoutErrorRateHigh (error_rate=34%) severity=critical");
  return out;
}

export const loadSampleIncident = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ clusterId: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    const { data: cluster, error } = await context.supabase
      .from("clusters")
      .select("id, user_id")
      .eq("id", data.clusterId)
      .maybeSingle();
    if (error || !cluster) throw new Error("Cluster not found");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    return insertLogs(supabaseAdmin, cluster, sampleIncident());
  });
