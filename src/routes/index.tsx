import { createFileRoute, Link } from "@tanstack/react-router";
import { Activity, FileSearch, Siren, Terminal } from "lucide-react";
import { Button } from "@/components/ui/button";
import { BrandMark } from "@/components/monitoring/primitives";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "incidentGPT — AI first responder for Kubernetes" },
      { name: "description", content: "Stream Kubernetes logs in. Get a root-cause triage out — before on-call even starts." },
      { property: "og:title", content: "incidentGPT — AI first responder for Kubernetes" },
      { property: "og:description", content: "Stream Kubernetes logs in. Get a root-cause triage out — before on-call even starts." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Index,
});

const features = [
  { icon: Terminal, title: "Ship logs in minutes", body: "Point Fluent Bit, Vector or any HTTP shipper at your ingest URL." },
  { icon: FileSearch, title: "RAG over your errors", body: "Warnings and errors are embedded for semantic search across pods." },
  { icon: Activity, title: "Correlated timeline", body: "Deploys, OOMKills, DB exhaustion and 5xx stitched into one story." },
  { icon: Siren, title: "Hand-off ready", body: "TL;DR, impact, root cause and kubectl next steps for on-call." },
];

function Index() {
  return (
    <div className="relative min-h-screen overflow-hidden">
      <div className="pointer-events-none absolute inset-0 grid-bg opacity-30 [mask-image:radial-gradient(ellipse_at_top,black,transparent_70%)]" />
      <div className="pointer-events-none absolute inset-0 bg-signal" />
      <header className="relative mx-auto flex max-w-6xl items-center justify-between px-6 py-6">
        <div className="flex items-center gap-2">
          <BrandMark />
          <span className="text-sm font-bold uppercase tracking-[0.28em]">
            Incident<span className="text-primary">GPT</span>
          </span>
        </div>
        <Button asChild variant="ghost"><Link to="/auth">Sign in</Link></Button>
      </header>
      <main className="relative mx-auto max-w-6xl px-6 pb-24 pt-16">
        <p className="font-mono text-xs uppercase tracking-[0.25em] text-primary">● first responder online</p>
        <h1 className="mt-6 max-w-3xl text-5xl font-bold leading-[1.05] tracking-tight md:text-7xl">
          Root cause, <span className="text-primary">before</span> the pager stops ringing.
        </h1>
        <p className="mt-6 max-w-xl text-lg text-muted-foreground">
          incidentGPT reads your Kubernetes logs and hands on-call a cited triage — what broke, why, and what to run next.
        </p>
        <div className="mt-10 flex gap-3">
          <Button asChild size="lg" className="shadow-glow"><Link to="/chat">Open console</Link></Button>
          <Button asChild size="lg" variant="outline"><Link to="/clusters">Connect a cluster</Link></Button>
        </div>

        <div className="mt-16 rounded-lg border bg-card/60 p-5 font-mono text-xs leading-relaxed backdrop-blur">
          <div className="text-muted-foreground">$ incidentgpt triage --cluster prod-eu --since 30m</div>
          <div className="mt-3 text-destructive">✖ payments-api OOMKilled ×3 · CrashLoopBackOff</div>
          <div className="text-warning">▲ postgres-0: too many connections for role "payments"</div>
          <div className="text-warning">▲ ingress 504 on POST /api/checkout (34% error rate)</div>
          <div className="mt-3 text-success">→ Likely cause: ReconcileJob in v2.14.0 loads 2.4M rows into heap. Roll back deploy a91f3e2.</div>
        </div>

        <div className="mt-16 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {features.map((f) => (
            <div key={f.title} className="rounded-lg border bg-card/40 p-5">
              <f.icon className="size-5 text-primary" />
              <h3 className="mt-4 font-semibold">{f.title}</h3>
              <p className="mt-1 text-sm text-muted-foreground">{f.body}</p>
            </div>
          ))}
        </div>
      </main>
    </div>
  );
}
