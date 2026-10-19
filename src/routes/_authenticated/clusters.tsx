import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useState } from "react";
import { toast } from "sonner";
import { Copy, FlaskConical, Trash2 } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { loadSampleIncident } from "@/lib/clusters.functions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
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
      const out: Record<string, number> = {};
      for (const c of clusters.data ?? []) {
        const { count } = await supabase.from("log_entries").select("id", { count: "exact", head: true }).eq("cluster_id", c.id);
        out[c.id] = count ?? 0;
      }
      return out;
    },
    enabled: !!clusters.data,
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

        <div className="mt-8 space-y-6">
          {clusters.data?.map((c) => (
            <div key={c.id} className="hud-panel rounded-lg border bg-card p-5">
              <div className="flex items-center justify-between">
                <div>
                  <h2 className="font-semibold">{c.name}</h2>
                  <p className="font-mono text-xs text-muted-foreground">{counts.data?.[c.id] ?? "…"} log lines</p>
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
