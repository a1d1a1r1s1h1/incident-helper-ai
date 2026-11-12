import { createFileRoute, Link, Outlet, useLocation, useNavigate, useParams } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Boxes, LayoutDashboard, LogOut, Menu, Plus, Server, Siren, Trash2 } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/use-auth";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { setFixtureMode, useDataMode } from "@/lib/incidentgpt/data-mode";
import { useBackendStatus } from "@/lib/incidentgpt/source";
import { BackendPill, BrandMark, DemoBadge } from "@/components/monitoring/primitives";
import { ToolLinks } from "@/components/monitoring/tool-links";

export const Route = createFileRoute("/_authenticated")({
  ssr: false,
  component: Layout,
});

export const threadsQuery = {
  queryKey: ["threads"],
  queryFn: async () => {
    const { data, error } = await supabase
      .from("threads")
      .select("id, title, updated_at, cluster_id")
      .order("updated_at", { ascending: false });
    if (error) throw error;
    return data;
  },
};

export const clustersQuery = {
  queryKey: ["clusters"],
  queryFn: async () => {
    const { data, error } = await supabase.from("clusters").select("*").order("created_at");
    if (error) throw error;
    return data;
  },
};

export async function createThread(clusterId: string | null) {
  const { data: u } = await supabase.auth.getUser();
  if (!u.user) throw new Error("Please sign in again to start a triage.");
  const { data, error } = await supabase
    .from("threads")
    .insert({ user_id: u.user.id, cluster_id: clusterId })
    .select("id")
    .single();
  if (error) throw error;
  return data.id;
}

function Layout() {
  const { user, loading } = useAuth();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const params = useParams({ strict: false }) as { threadId?: string };
  const pathname = useLocation({ select: (l) => l.pathname });
  const mode = useDataMode();
  const backend = useBackendStatus();
  const [navOpen, setNavOpen] = useState(false);
  const [creatingThread, setCreatingThread] = useState(false);
  const threads = useQuery({ ...threadsQuery, enabled: !!user });
  const clusters = useQuery({ ...clustersQuery, enabled: !!user });

  useEffect(() => {
    if (!loading && !user) navigate({ to: "/auth" });
  }, [loading, user, navigate]);

  if (loading || !user) {
    return <div className="flex min-h-screen items-center justify-center font-mono text-sm text-muted-foreground">connecting…</div>;
  }

  async function newThread() {
    if (creatingThread) return;
    setCreatingThread(true);
    try {
      const availableClusters = await qc.fetchQuery(clustersQuery);
      const c = availableClusters[0];
      if (!c) {
        toast.info("Add a cluster before starting a log triage.");
        setNavOpen(false);
        await navigate({ to: "/clusters" });
        return;
      }
      const id = await createThread(c.id);
      await qc.invalidateQueries({ queryKey: ["threads"] });
      setNavOpen(false);
      await navigate({ to: "/chat/$threadId", params: { threadId: id } });
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not start a triage. Please try again.");
    } finally {
      setCreatingThread(false);
    }
  }

  async function deleteThread(id: string) {
    await supabase.from("threads").delete().eq("id", id);
    await qc.invalidateQueries({ queryKey: ["threads"] });
    if (params.threadId === id) navigate({ to: "/chat" });
  }

  const navCls = "flex items-center gap-2 rounded-md border border-transparent px-2 py-1.5 text-xs uppercase tracking-[0.16em] text-sidebar-foreground/80 hover:bg-sidebar-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sidebar-ring [&.active]:border-sidebar-primary/50 [&.active]:bg-sidebar-accent [&.active]:text-sidebar-primary";
  const onChat = pathname.startsWith("/chat");

  return (
    <div className="flex h-screen">
      <aside className={cn("fixed inset-y-0 left-0 z-40 flex w-64 shrink-0 -translate-x-full flex-col border-r border-sidebar-border bg-sidebar backdrop-blur-md text-sidebar-foreground transition-transform md:static md:translate-x-0", navOpen && "translate-x-0")}>
        <Link to="/" className="flex items-center gap-2 px-4 py-4">
          <BrandMark />
          <span className="text-sm font-bold uppercase tracking-[0.28em]">
            Incident<span className="text-primary">GPT</span>
          </span>
        </Link>
        <nav className="space-y-0.5 px-2" aria-label="Main">
          <Link to="/dashboard" className={navCls} onClick={() => setNavOpen(false)}><LayoutDashboard className="size-4" />Overview</Link>
          <Link to="/incidents" className={navCls} onClick={() => setNavOpen(false)}><Siren className="size-4" />Incidents</Link>
          <Link to="/infrastructure" className={navCls} onClick={() => setNavOpen(false)}><Boxes className="size-4" />Infrastructure</Link>
          <Link to="/clusters" className={navCls} onClick={() => setNavOpen(false)}><Server className="size-4" />Clusters</Link>
        </nav>
        <div className="mt-5 flex items-center justify-between px-4">
          <span className="font-mono text-[10px] uppercase tracking-widest text-muted-foreground">Log triage</span>
          <span className="rounded bg-muted px-1.5 font-mono text-[9px] uppercase text-muted-foreground">Beta · standalone</span>
        </div>
        <div className="mt-2 px-3">
          <Button onClick={newThread} disabled={creatingThread} aria-busy={creatingThread} size="sm" variant="secondary" className="w-full justify-start gap-2"><Plus className="size-4" />{creatingThread ? "Opening…" : "New triage"}</Button>
        </div>
        <nav className="mt-2 flex-1 space-y-0.5 overflow-y-auto px-2" aria-label="Triages">
          {threads.data?.map((t) => (
            <div
              key={t.id}
              className={cn(
                "group flex items-center rounded-md text-sm hover:bg-sidebar-accent",
                params.threadId === t.id && "bg-sidebar-accent text-sidebar-accent-foreground",
              )}
            >
              <Link to="/chat/$threadId" params={{ threadId: t.id }} onClick={() => setNavOpen(false)} className="min-w-0 flex-1 truncate px-2 py-1.5">
                {t.title}
              </Link>
              <button
                type="button"
                aria-label="Delete triage"
                onClick={() => deleteThread(t.id)}
                className="mr-1 hidden rounded p-1 text-muted-foreground hover:text-destructive group-hover:block"
              >
                <Trash2 className="size-3.5" />
              </button>
            </div>
          ))}
          {threads.data?.length === 0 && <p className="px-2 py-2 text-xs text-muted-foreground">No triages yet.</p>}
        </nav>
        <div className="border-t border-sidebar-border p-2">
          <button
            type="button"
            onClick={() => supabase.auth.signOut()}
            className="flex w-full items-center gap-2 rounded-md px-2 py-2 text-sm text-muted-foreground hover:bg-sidebar-accent"
          >
            <LogOut className="size-4" /><span className="truncate">{user.email}</span>
          </button>
        </div>
      </aside>
      {navOpen && <button type="button" aria-label="Close menu" className="fixed inset-0 z-30 bg-background/70 md:hidden" onClick={() => setNavOpen(false)} />}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="hud-line flex h-12 shrink-0 items-center gap-3 border-b px-3 md:px-5">
          <Button size="icon" variant="ghost" className="md:hidden" aria-label="Open menu" onClick={() => setNavOpen(true)}><Menu className="size-4" /></Button>
          <span className="font-mono text-xs text-muted-foreground">{onChat ? "log-triage (beta)" : pathname.split("/")[1] || "overview"}</span>
          <div className="ml-auto flex items-center gap-3">
            <ToolLinks />
            {mode === "fixtures" ? (
              <button type="button" onClick={() => setFixtureMode(false)} className="rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring" title="Turn off demo data">
                <DemoBadge />
              </button>
            ) : (
              <BackendPill view={backend} />
            )}
          </div>
        </header>
        {mode === "fixtures" && !onChat && (
          <div role="status" className="flex items-center justify-between gap-3 border-b border-demo/40 bg-demo/15 px-5 py-1.5 text-xs text-demo-foreground">
            <span>
              <strong className="font-mono tracking-widest">DEMO DATA</strong> — illustrative sample for design preview. Not your cluster; no backend request is made.
            </span>
            <button type="button" onClick={() => setFixtureMode(false)} className="shrink-0 underline underline-offset-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
              Exit demo
            </button>
          </div>
        )}
        {onChat && (
          <div className="border-b bg-muted/40 px-5 py-1.5 text-xs text-muted-foreground">
            Standalone beta: this log-triage chat works on logs shipped to this app only. It is not live IncidentGPT diagnosis.
          </div>
        )}
        <main className="min-h-0 flex-1"><Outlet /></main>
      </div>
    </div>
  );
}
