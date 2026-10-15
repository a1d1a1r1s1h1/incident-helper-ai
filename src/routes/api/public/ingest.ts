import { createFileRoute } from "@tanstack/react-router";
import { insertLogs, normalizeRecords } from "@/lib/server/ingest";

export const Route = createFileRoute("/api/public/ingest")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const auth = request.headers.get("authorization") ?? "";
        const token =
          (auth.toLowerCase().startsWith("bearer ") ? auth.slice(7).trim() : "") ||
          request.headers.get("x-ingest-token") ||
          new URL(request.url).searchParams.get("token") ||
          "";
        if (!/^[a-f0-9]{48}$/.test(token)) {
          return Response.json({ error: "Missing or invalid ingest token" }, { status: 401 });
        }
        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
        const { data: cluster } = await supabaseAdmin
          .from("clusters")
          .select("id, user_id")
          .eq("ingest_token", token)
          .maybeSingle();
        if (!cluster) return Response.json({ error: "Unknown ingest token" }, { status: 401 });

        let body: unknown;
        try {
          const text = await request.text();
          if (text.length > 5_000_000) {
            return Response.json({ error: "Payload too large (max 5MB)" }, { status: 413 });
          }
          // Support NDJSON as well as JSON arrays
          body = text.trim().startsWith("[") || text.trim().startsWith("{\"logs\"")
            ? JSON.parse(text)
            : text.split("\n").filter(Boolean).map((l) => JSON.parse(l));
        } catch {
          return Response.json({ error: "Body must be JSON or NDJSON" }, { status: 400 });
        }
        const records = normalizeRecords(body).slice(0, 5000);
        if (records.length === 0) return Response.json({ inserted: 0 });
        try {
          const result = await insertLogs(supabaseAdmin, cluster, records);
          return Response.json(result);
        } catch (e) {
          console.error(e);
          return Response.json({ error: (e as Error).message }, { status: 500 });
        }
      },
    },
  },
});
