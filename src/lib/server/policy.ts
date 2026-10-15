/** Fail-closed policy gate for the closed remediation catalogue. */
export const ACTIONS = ["restart_pod", "rollback_deployment", "scale_replicas"] as const;
export type Action = (typeof ACTIONS)[number];

const PROTECTED_NS = new Set(["kube-system", "kube-public", "kube-node-lease", "ingress-nginx", "cert-manager", "monitoring"]);
const NAME_RE = /^[a-z0-9]([-a-z0-9]*[a-z0-9])?$/;

export type PolicyCheck = { name: string; passed: boolean; detail: string };
export type PolicyResult = { allowed: boolean; checks: PolicyCheck[]; kubectl: string | null };

export function evaluatePolicy(input: {
  action: string;
  namespace: string;
  target: string;
  replicas: number | null;
  evidenceIds: number[];
  knownEvidenceIds: Set<number>;
}): PolicyResult {
  const checks: PolicyCheck[] = [];
  const add = (name: string, passed: boolean, detail: string) => checks.push({ name, passed, detail });

  const inCatalogue = (ACTIONS as readonly string[]).includes(input.action);
  add("action_in_catalogue", inCatalogue, inCatalogue ? input.action : `"${input.action}" is not an allowed action`);
  add("valid_names", NAME_RE.test(input.namespace) && NAME_RE.test(input.target), "namespace/target must be DNS-1123 names");
  add("namespace_not_protected", !PROTECTED_NS.has(input.namespace), PROTECTED_NS.has(input.namespace) ? `${input.namespace} is protected` : "ok");
  const cited = input.evidenceIds.length > 0 && input.evidenceIds.every((id) => input.knownEvidenceIds.has(id));
  add("evidence_grounded", cited, cited ? `${input.evidenceIds.length} verified reference(s)` : "every evidence id must exist in this cluster's logs");
  if (input.action === "scale_replicas") {
    const ok = input.replicas != null && Number.isInteger(input.replicas) && input.replicas >= 1 && input.replicas <= 10;
    add("replicas_in_bounds", ok, "replicas must be an integer 1-10");
  }

  const allowed = checks.every((c) => c.passed);
  let kubectl: string | null = null;
  if (allowed) {
    const ns = `-n ${input.namespace}`;
    kubectl =
      input.action === "restart_pod" ? `kubectl delete pod ${input.target} ${ns}`
      : input.action === "rollback_deployment" ? `kubectl rollout undo deployment/${input.target} ${ns}`
      : `kubectl scale deployment/${input.target} --replicas=${input.replicas} ${ns}`;
  }
  return { allowed, checks, kubectl };
}
