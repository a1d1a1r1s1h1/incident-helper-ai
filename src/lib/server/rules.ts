/** Deterministic, explainable root-cause rules. Run before any LLM reasoning. */
export type EvidenceRow = {
  id: number;
  ts: string;
  namespace: string | null;
  pod: string | null;
  level: string;
  message: string;
};

export type Hypothesis = {
  rule: string;
  title: string;
  target: string | null;
  namespace: string | null;
  score: number;
  explanation: string;
  evidence_ids: number[];
  suggested_action: "restart_pod" | "rollback_deployment" | "scale_replicas" | null;
};

type Rule = {
  id: string;
  title: string;
  weight: number;
  match: RegExp;
  explain: string;
  action: Hypothesis["suggested_action"];
  /** extract the affected workload from a matching line */
  target?: (r: EvidenceRow) => string | null;
};

const podFromKubelet = (r: EvidenceRow) => r.message.match(/pod [\w-]+\/([\w-]+)/)?.[1] ?? r.pod;

const RULES: Rule[] = [
  { id: "oom_killed", title: "Container OOMKilled / out of memory", weight: 0.9,
    match: /oomkilled|outofmemoryerror|exit code 137|java heap space/i,
    explain: "Container exceeded its memory limit and was killed by the kernel.", action: "rollback_deployment", target: podFromKubelet },
  { id: "crashloop", title: "Pod in CrashLoopBackOff", weight: 0.8,
    match: /crashloopbackoff|back-off restarting failed container/i,
    explain: "Kubelet is repeatedly restarting a failing container.", action: "restart_pod", target: podFromKubelet },
  { id: "db_conn_exhaustion", title: "Database connection pool exhaustion", weight: 0.75,
    match: /too many connections|connection slots are reserved|connection is not available|hikaripool/i,
    explain: "Clients cannot obtain database connections; the pool or server limit is saturated.", action: "scale_replicas" },
  { id: "upstream_timeout", title: "Upstream timeouts / 5xx at the edge", weight: 0.55,
    match: /upstream timed out|upstream timeout|504|502|connection timed out/i,
    explain: "Callers time out waiting on a downstream service; usually a symptom, not the root cause.", action: null },
  { id: "recent_deploy", title: "Recent deployment preceded errors", weight: 0.6,
    match: /deployed image|rolled out|new replicaset|image .*:v\d/i,
    explain: "A rollout happened shortly before errors began; a regression is likely.", action: "rollback_deployment" },
  { id: "conn_refused", title: "Connection refused to dependency", weight: 0.5,
    match: /connection refused|econnrefused|no such host|dns/i,
    explain: "A dependency is down or unreachable.", action: "restart_pod" },
];

/** Derive deployment name from a pod name like payments-api-6c4d9-hk2lm -> payments-api */
export function deploymentFromPod(pod: string): string {
  return pod.replace(/-[a-z0-9]{5,10}-[a-z0-9]{5}$/, "").replace(/-\d+$/, "");
}

export function rankHypotheses(rows: EvidenceRow[]): Hypothesis[] {
  const out: Hypothesis[] = [];
  const firstError = rows.filter((r) => r.level !== "info" && r.level !== "debug").map((r) => r.ts).sort()[0];
  for (const rule of RULES) {
    const hits = rows.filter((r) => rule.match.test(r.message));
    if (hits.length === 0) continue;
    if (rule.id === "recent_deploy" && !(firstError && hits.some((h) => h.ts <= firstError))) continue;
    // group by affected target
    const groups = new Map<string, EvidenceRow[]>();
    for (const h of hits) {
      const t = rule.target ? rule.target(h) : h.pod;
      const key = `${h.namespace ?? ""}|${t ?? ""}`;
      groups.set(key, [...(groups.get(key) ?? []), h]);
    }
    for (const [key, g] of groups) {
      const [ns, target] = key.split("|");
      const volume = Math.min(1, Math.log10(g.length + 1) / 1.5);
      const severity = g.some((x) => x.level === "fatal") ? 1 : g.some((x) => x.level === "error") ? 0.85 : 0.6;
      const score = Number((rule.weight * (0.5 + 0.3 * volume + 0.2 * severity)).toFixed(3));
      out.push({
        rule: rule.id,
        title: rule.title,
        namespace: ns || null,
        target: target || null,
        score,
        explanation: `${rule.explain} ${g.length} matching line(s).`,
        evidence_ids: g.slice(0, 6).map((x) => x.id),
        suggested_action: rule.action,
      });
    }
  }
  return out.sort((a, b) => b.score - a.score).slice(0, 8);
}
