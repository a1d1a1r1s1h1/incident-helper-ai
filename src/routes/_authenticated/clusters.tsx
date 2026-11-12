import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useState } from "react";
import { toast } from "sonner";
import { Copy, FlaskConical, Trash2 } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { loadSampleIncident } from "@/lib/clusters.functions";
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { clusterStatus } from "@/lib/cluster-status";
import { clustersQuery, createThread } from "../_authenticated";

export const Route = createFileRoute("/_authenticated/clusters")({
  head: () => ({
    meta: [
      { title: "Clusters — incidentGPT" },
      { name: "description", content: "Connect Kubernetes clusters and ship logs to incidentGPT." },
      { property: "og:title", content: "Clusters — incidentGPT" },
      { property: "og:description", content: "Connect Kubernetes clusters and ship logs to incidentGPT." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: ClustersPage,
});

function fluentBit(url: string, token: string) {
  const u = new URL(url);
  return `[OUTPUT]
    Name            http
    Match           kube.*
    Host            ${u.host}
    Port            443
    URI             ${u.pathname}
    Format          json
    tls             On
    Header          Authorization Bearer ${token}
    json_date_key   date
    json_date_format iso8601`;
}

function ClustersPage() {
  const qc = useQueryClient();
  const navigate = useNavigate();
  const clusters = useQuery(clustersQuery);
  const counts = useQuery({
    queryKey: ["log-counts"],
    queryFn: async () => {
      const out: Record<string, { count: number; lastTs: string | null }> = {};
      await Promise.all((clusters.data ?? []).map(async (c) => {
        const [{ count }, { data: newest }] = await Promise.all([
          supabase.from("log_entries").select("id", { count: "exact", head: true }).eq("cluster_id", c.id),
          supabase.from("log_entries").select("ts").eq("cluster_id", c.id).order("ts", { ascending: false }).limit(1),
        ]);
        out[c.id] = { count: count ?? 0, lastTs: newest?.[0]?.ts ?? null };
      }));
      return out;
    },
    enabled: !!clusters.data,
    refetchInterval: 15_000,
  });
  const [name, setName] = useState("");
  const [loadingId, setLoadingId] = useState<string | null>(null);
  const loadSample = useServerFn(loadSampleIncident);
  const ingestUrl = typeof window !== "undefined" ? `${window.location.origin}/api/public/ingest` : "";

  async function add(e: React.FormEvent) {
    e.preventDefault();
    const { data: u } = await supabase.auth.getUser();
    const { error } = await supabase.from("clusters").insert({ name: name.trim(), user_id: u.user!.id });
    if (error) return toast.error(error.message);
    setName("");
    qc.invalidateQueries({ queryKey: ["clusters"] });
  }

  async function sample(id: string) {
    setLoadingId(id);
    try {
      const r = await loadSample({ data: { clusterId: id } });
      toast.success(`Loaded ${r.inserted} sample log lines`);
      qc.invalidateQueries({ queryKey: ["log-counts"] });
      const tid = await createThread(id);
      await qc.invalidateQueries({ queryKey: ["threads"] });
      navigate({ to: "/chat/$threadId", params: { threadId: tid } });
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setLoadingId(null);
    }
  }

  async function remove(id: string) {
    if (!confirm("Delete this cluster and all its logs?")) return;
    await supabase.from("clusters").delete().eq("id", id);
    qc.invalidateQueries({ queryKey: ["clusters"] });
  }

  const copy = (t: string) => { navigator.clipboard.writeText(t); toast.success("Copied"); };

  return (
    <div className="h-full overflow-y-auto">
      <div className="mx-auto max-w-3xl px-6 py-10">
        <h1 className="text-3xl font-bold">Clusters</h1>
        <p className="mt-2 text-sm text-muted-foreground">Each cluster gets its own ingest token. Ship container logs over HTTP (JSON or NDJSON).</p>
        <form onSubmit={add} className="mt-6 flex gap-2">
          <Input placeholder="prod-eu-1" value={name} onChange={(e) => setName(e.target.value)} required />
          <Button type="submit">Add cluster</Button>
        </form>

        <HowTo />

        <div className="mt-8 space-y-6">
          {clusters.data?.map((c) => (
            <div key={c.id} className="hud-panel rounded-lg border bg-card p-5">
              <div className="flex items-center justify-between">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="font-semibold">{c.name}</h2>
                    {counts.data?.[c.id] && <StatusBadge lastTs={counts.data[c.id]!.lastTs} />}
                  </div>
                  <p className="font-mono text-xs text-muted-foreground">{counts.data?.[c.id]?.count ?? "…"} log lines</p>
                </div>
                <div className="flex gap-2">
                  <Button size="sm" variant="secondary" disabled={loadingId === c.id} onClick={() => sample(c.id)}>
                    <FlaskConical className="size-4" />{loadingId === c.id ? "Loading…" : "Load sample incident"}
                  </Button>
                  <Button size="icon" variant="ghost" aria-label="Delete cluster" onClick={() => remove(c.id)}>
                    <Trash2 className="size-4" />
                  </Button>
                </div>
              </div>
              <div className="mt-4 space-y-2 font-mono text-xs">
                <Row label="URL" value={ingestUrl} onCopy={copy} />
                <Row label="Token" value={c.ingest_token} onCopy={copy} />
              </div>
              <details className="mt-4">
                <summary className="cursor-pointer text-sm text-muted-foreground">Fluent Bit / curl setup</summary>
                <pre className="mt-3 overflow-x-auto rounded-md bg-background p-3 font-mono text-xs">{fluentBit(ingestUrl, c.ingest_token)}</pre>
                <pre className="mt-3 overflow-x-auto rounded-md bg-background p-3 font-mono text-xs">{`curl -X POST ${ingestUrl} \\
  -H "Authorization: Bearer ${c.ingest_token}" \\
  -H "Content-Type: application/json" \\
  -d '[{"log":"connection refused","kubernetes":{"namespace_name":"shop","pod_name":"api-1"}}]'`}</pre>
              </details>
            </div>
          ))}
          {clusters.data?.length === 0 && (
            <p className="rounded-lg border border-dashed p-8 text-center text-sm text-muted-foreground">
              Add your first cluster, then load the sample incident to see incidentGPT in action.
            </p>
          )}
        </div>
      </div>
    </div>
  );
}

function Row({ label, value, onCopy }: { label: string; value: string; onCopy: (v: string) => void }) {
  return (
    <div className="flex items-center gap-2 rounded-md bg-background px-3 py-2">
      <span className="w-12 text-muted-foreground">{label}</span>
      <span className="min-w-0 flex-1 truncate">{value}</span>
      <button type="button" aria-label={`Copy ${label}`} onClick={() => onCopy(value)} className="text-muted-foreground hover:text-foreground">
        <Copy className="size-3.5" />
      </button>
    </div>
  );
}

const STEPS = [
  {
    title: "Name the cluster",
    body: "Type a name above (e.g. prod-eu-1) and click Add cluster. incidentGPT creates it and gives it its own ingest token.",
  },
  {
    title: "Copy the URL and token",
    body: "Both appear on the cluster card, with a copy button. The token is a password: anyone holding it can write logs into that cluster, so keep it out of git and out of browser code.",
  },
  {
    title: "Point your log shipper at the URL",
    body: "Send JSON or NDJSON lines with an Authorization: Bearer <token> header. Fluent Bit, Vector, Fluentd or a plain curl all work — snippets below.",
  },
  {
    title: "Check the count, then triage",
    body: "The log-line count on the card rises as lines arrive. Then open New triage and incidentGPT reads the logs shipped for that cluster. No cluster handy? Load sample incident writes synthetic logs so you can try it first.",
  },
];

const FLUENT_BIT_HELP = `[OUTPUT]
    Name            http
    Match           kube.*
    Host            <your-app-host>
    Port            443
    URI             /api/public/ingest
    Format          json
    tls             On
    Header          Authorization Bearer <your-token>
    json_date_key   date
    json_date_format iso8601`;

const CURL_HELP = `curl -X POST https://<your-app-host>/api/public/ingest \\
  -H "Authorization: Bearer <your-token>" \\
  -H "Content-Type: application/json" \\
  -d '[{"log":"connection refused","kubernetes":{"namespace_name":"shop","pod_name":"api-1"}}]'`;

const FIELDS = [
  ["message", "log, message, msg or MESSAGE. A line with no message is dropped."],
  ["namespace", "kubernetes.namespace_name (Fluent Bit), or namespace."],
  ["pod", "kubernetes.pod_name, or pod."],
  ["container", "kubernetes.container_name, or container."],
  ["level", "level, severity or lvl. Without one it is read from the message (error, oomkilled, crashloopbackoff, timeout, refused…)."],
  ["time", "date, timestamp, time, @timestamp or ts. Without one, now is used."],
];

function HowTo() {
  return (
    <section className="hud-panel mt-6 rounded-lg border bg-card">
      <header className="border-b border-border px-4 py-2.5">
        <h2 className="font-mono text-[11px] uppercase tracking-widest text-muted-foreground">How to connect a cluster</h2>
      </header>
      <ol className="grid gap-5 p-4 sm:grid-cols-2">
        {STEPS.map((s, i) => (
          <li key={s.title} className="flex gap-3">
            <span className="mt-0.5 flex size-6 shrink-0 items-center justify-center rounded border border-primary/40 bg-primary/10 font-mono text-xs text-primary">{i + 1}</span>
            <div className="min-w-0">
              <h3 className="text-sm font-medium">{s.title}</h3>
              <p className="mt-1 text-xs leading-relaxed text-muted-foreground">{s.body}</p>
            </div>
          </li>
        ))}
      </ol>
      <Accordion type="multiple" className="border-t border-border px-4">
        <AccordionItem value="fluentbit" className="border-0">
          <AccordionTrigger className="py-3 text-sm hover:no-underline">Fluent Bit output (Kubernetes)</AccordionTrigger>
          <AccordionContent className="pb-4">
            <p className="mb-3 text-xs text-muted-foreground">
              Put this in the output section of the Fluent Bit ConfigMap your DaemonSet uses, then roll the DaemonSet. Replace the host and token with the values on your cluster card.
            </p>
            <pre className="overflow-x-auto rounded-md bg-background p-3 font-mono text-xs">{FLUENT_BIT_HELP}</pre>
          </AccordionContent>
        </AccordionItem>
        <AccordionItem value="curl" className="border-0">
          <AccordionTrigger className="py-3 text-sm hover:no-underline">curl one-liner (test it in 10 seconds)</AccordionTrigger>
          <AccordionContent className="pb-4">
            <p className="mb-3 text-xs text-muted-foreground">Run it from a terminal with the real host and token from your cluster card. The log-line count on the card should go up.</p>
            <pre className="overflow-x-auto rounded-md bg-background p-3 font-mono text-xs">{CURL_HELP}</pre>
          </AccordionContent>
        </AccordionItem>
        <AccordionItem value="format" className="border-0">
          <AccordionTrigger className="py-3 text-sm hover:no-underline">What the logs must look like</AccordionTrigger>
          <AccordionContent className="pb-4">
            <p className="mb-3 text-xs text-muted-foreground">
              Send a JSON array, one JSON object per line (NDJSON), or {"{"}"logs": [...]{"}"}. Batches are capped at 5 MB and 5,000 lines; messages over 8,000 characters are trimmed.
            </p>
            <dl className="grid gap-2 sm:grid-cols-[9rem_1fr]">
              {FIELDS.map(([f, d]) => (
                <div key={f} className="contents">
                  <dt className="font-mono text-xs text-primary">{f}</dt>
                  <dd className="text-xs text-muted-foreground">{d}</dd>
                </div>
              ))}
            </dl>
            <p className="mt-3 text-xs text-muted-foreground">
              Every level is stored. Only warn, error and fatal lines are indexed for semantic search, so triage can find them by meaning rather than by keyword.
            </p>
          </AccordionContent>
        </AccordionItem>
        <AccordionItem value="trouble" className="border-0">
          <AccordionTrigger className="py-3 text-sm hover:no-underline">If nothing shows up</AccordionTrigger>
          <AccordionContent className="pb-4">
            <ul className="grid gap-2 text-xs text-muted-foreground">
              <li><span className="font-mono text-foreground">401 Missing or invalid ingest token</span> — the header is missing, or the token isn't the 48-character value from the card.</li>
              <li><span className="font-mono text-foreground">401 Unknown ingest token</span> — that token isn't registered. Copy it again from the cluster card.</li>
              <li><span className="font-mono text-foreground">400 Body must be JSON or NDJSON</span> — every line must be valid JSON, or send one JSON array.</li>
              <li><span className="font-mono text-foreground">413 Payload too large</span> — keep each request under 5 MB.</li>
              <li><span className="font-mono text-foreground">{"{"}"inserted": 0{"}"}</span> — the lines arrived but none had a message field.</li>
            </ul>
          </AccordionContent>
        </AccordionItem>
      </Accordion>
    </section>
  );
}

function StatusBadge({ lastTs }: { lastTs: string | null }) {
  const st = clusterStatus(lastTs);
  const tone =
    st.kind === "connected" ? "border-success/40 bg-success/10 text-success"
    : st.kind === "waiting" ? "border-warning/40 bg-warning/10 text-warning"
    : "border-border bg-muted text-muted-foreground";
  const dot = st.kind === "connected" ? "bg-success" : st.kind === "waiting" ? "bg-warning" : "bg-muted-foreground";
  return (
    <span className={`inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-xs ${tone}`}>
      <span className={`size-2 rounded-full ${dot}`} aria-hidden />
      {st.label}
    </span>
  );
}
