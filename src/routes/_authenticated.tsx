import { createFileRoute, Link, Outlet, useNavigate, useParams } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect } from "react";
import { LayoutDashboard, LogOut, Network, Plus, Server, Siren, Trash2 } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/use-auth";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import logo from "@/assets/logo.png";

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
  const { data, error } = await supabase
    .from("threads")
    .insert({ user_id: u.user!.id, cluster_id: clusterId })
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
  const threads = useQuery({ ...threadsQuery, enabled: !!user });
  const clusters = useQuery({ ...clustersQuery, enabled: !!user });

  useEffect(() => {
    if (!loading && !user) navigate({ to: "/auth" });
  }, [loading, user, navigate]);

  if (loading || !user) {
    return <div className="flex min-h-screen items-center justify-center font-mono text-sm text-muted-foreground">connecting…</div>;
  }

  async function newThread() {
    const c = clusters.data?.[0];
    if (!c) return navigate({ to: "/clusters" });
    const id = await createThread(c.id);
    await qc.invalidateQueries({ queryKey: ["threads"] });
    navigate({ to: "/chat/$threadId", params: { threadId: id } });
  }

  async function deleteThread(id: string) {
    await supabase.from("threads").delete().eq("id", id);
    await qc.invalidateQueries({ queryKey: ["threads"] });
    if (params.threadId === id) navigate({ to: "/chat" });
  }

  return (
    <div className="flex h-screen bg-background">
      <aside className="flex w-64 shrink-0 flex-col border-r border-sidebar-border bg-sidebar text-sidebar-foreground">
        <Link to="/" className="flex items-center gap-2 px-4 py-4">
          <img src={logo} alt="" width={26} height={26} className="size-6" />
          <span className="font-semibold tracking-tight">incidentGPT</span>
        </Link>
        <div className="px-3">
          <Button onClick={newThread} className="w-full justify-start gap-2"><Plus className="size-4" />New triage</Button>
        </div>
        <div className="mt-4 px-4 font-mono text-[10px] uppercase tracking-widest text-muted-foreground">Triages</div>
        <nav className="mt-2 flex-1 space-y-0.5 overflow-y-auto px-2">
          {threads.data?.map((t) => (
            <div
              key={t.id}
              className={cn(
                "group flex items-center rounded-md text-sm hover:bg-sidebar-accent",
                params.threadId === t.id && "bg-sidebar-accent text-sidebar-accent-foreground",
              )}
            >
              <Link to="/chat/$threadId" params={{ threadId: t.id }} className="min-w-0 flex-1 truncate px-2 py-2">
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
        <div className="space-y-1 border-t border-sidebar-border p-2">
          <Link to="/dashboard" className="flex items-center gap-2 rounded-md px-2 py-2 text-sm hover:bg-sidebar-accent [&.active]:bg-sidebar-accent">
            <LayoutDashboard className="size-4" />Dashboard
          </Link>
          <Link to="/incidents" className="flex items-center gap-2 rounded-md px-2 py-2 text-sm hover:bg-sidebar-accent [&.active]:bg-sidebar-accent">
            <Siren className="size-4" />Incidents
          </Link>
          <Link to="/infrastructure" className="flex items-center gap-2 rounded-md px-2 py-2 text-sm hover:bg-sidebar-accent [&.active]:bg-sidebar-accent">
            <Network className="size-4" />Infrastructure
          </Link>
          <Link to="/clusters" className="flex items-center gap-2 rounded-md px-2 py-2 text-sm hover:bg-sidebar-accent [&.active]:bg-sidebar-accent">
            <Server className="size-4" />Clusters
          </Link>
          <button
            type="button"
            onClick={() => supabase.auth.signOut()}
            className="flex w-full items-center gap-2 rounded-md px-2 py-2 text-sm text-muted-foreground hover:bg-sidebar-accent"
          >
            <LogOut className="size-4" /><span className="truncate">{user.email}</span>
          </button>
        </div>
      </aside>
      <main className="min-w-0 flex-1"><Outlet /></main>
    </div>
  );
}
