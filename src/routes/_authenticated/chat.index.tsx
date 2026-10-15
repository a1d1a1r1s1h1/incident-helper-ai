import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef } from "react";
import { supabase } from "@/integrations/supabase/client";
import { createThread } from "../_authenticated";

export const Route = createFileRoute("/_authenticated/chat/")({
  head: () => ({
    meta: [
      { title: "Console — incidentGPT" },
      { name: "description", content: "Your incidentGPT triage console." },
      { property: "og:title", content: "Console — incidentGPT" },
      { property: "og:description", content: "Your incidentGPT triage console." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: ChatIndex,
});

function ChatIndex() {
  const navigate = useNavigate();
  const qc = useQueryClient();
  const started = useRef(false);
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    (async () => {
      const { data: t } = await supabase.from("threads").select("id").order("updated_at", { ascending: false }).limit(1);
      if (t?.[0]) return navigate({ to: "/chat/$threadId", params: { threadId: t[0].id }, replace: true });
      const { data: c } = await supabase.from("clusters").select("id").order("created_at").limit(1);
      if (!c?.[0]) return navigate({ to: "/clusters", replace: true });
      const id = await createThread(c[0].id);
      await qc.invalidateQueries({ queryKey: ["threads"] });
      navigate({ to: "/chat/$threadId", params: { threadId: id }, replace: true });
    })();
  }, [navigate, qc]);
  return <div className="flex h-full items-center justify-center font-mono text-sm text-muted-foreground">opening console…</div>;
}
