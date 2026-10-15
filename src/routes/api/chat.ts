import { createFileRoute } from "@tanstack/react-router";
import { createClient } from "@supabase/supabase-js";
import { createOpenAI } from "@ai-sdk/openai";
import { convertToModelMessages, isStepCount, streamText, tool, type UIMessage } from "ai";
import { z } from "zod";
import type { Database } from "@/integrations/supabase/types";
import { embedTexts } from "@/lib/server/embed";
import {
  createLovableAiGatewayRunIdFetch,
  getLovableAiGatewayRunId,
  withLovableAiGatewayRunIdHeader,
} from "@/lib/server/run-id";

const MODEL = "openai/gpt-6-astra";

const INSTRUCTIONS = `You are incidentGPT, a senior SRE who performs first-pass triage on Kubernetes incidents BEFORE the on-call engineer starts.
You have tools that read the cluster's ingested container logs. Always ground conclusions in log evidence — call tools before answering; never invent pods, errors or timestamps.

Workflow:
1. get_log_overview to see which namespaces/pods are noisy and at what level.
2. search_logs (semantic) and query_logs (exact filters) to pull evidence and build a timeline.
3. Correlate across services (upstream/downstream, DB, ingress, kubelet events, deploys).

Respond in markdown with these sections:
## TL;DR — one or two sentences: what is broken and the most likely root cause, with confidence (High/Medium/Low).
## Impact — affected services/endpoints, user-facing symptoms.
## Timeline — bullet list, oldest first, with UTC times and pod names.
## Probable root cause — reasoning chain, citing specific log lines in \`code\`.
## Next steps for on-call — concrete, ordered, with kubectl commands where useful.
## Open questions — what the logs can't tell us.
For follow-up questions, answer directly and concisely, still citing evidence.`;

export const Route = createFileRoute("/api/chat")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const auth = request.headers.get("authorization") ?? "";
        const token = auth.startsWith("Bearer ") ? auth.slice(7) : "";
        if (!token) return Response.json({ error: "Unauthorized" }, { status: 401 });

        const url = process.env.SUPABASE_URL!;
        const key = process.env.SUPABASE_PUBLISHABLE_KEY!;
        const supabase = createClient<Database>(url, key, {
          global: { headers: { Authorization: `Bearer ${token}` } },
          auth: { persistSession: false, autoRefreshToken: false },
        });
        const { data: userData, error: userErr } = await supabase.auth.getUser(token);
        if (userErr || !userData.user) return Response.json({ error: "Unauthorized" }, { status: 401 });
        const userId = userData.user.id;

        const body = (await request.json()) as { messages?: UIMessage[]; threadId?: string };
        const messages = body.messages;
        const threadId = body.threadId;
        if (!Array.isArray(messages) || !threadId) {
          return Response.json({ error: "messages and threadId required" }, { status: 400 });
        }
        const { data: thread } = await supabase
          .from("threads")
          .select("id, title, cluster_id")
          .eq("id", threadId)
          .maybeSingle();
        if (!thread) return Response.json({ error: "Thread not found" }, { status: 404 });
        const clusterId = thread.cluster_id;

        // Persist the newest user message
        const last = messages[messages.length - 1];
        if (last?.role === "user") {
          const { error } = await supabase.from("messages").upsert(
            { thread_id: threadId, user_id: userId, sdk_id: last.id, role: "user", parts: last.parts as never },
            { onConflict: "thread_id,sdk_id" },
          );
          if (error) {
            console.error("save user message", error);
            return Response.json({ error: `Could not save message: ${error.message}` }, { status: 500 });
          }
          if (thread.title === "New triage") {
            const text = last.parts.map((p) => (p.type === "text" ? p.text : "")).join(" ").trim();
            if (text) await supabase.from("threads").update({ title: text.slice(0, 60) }).eq("id", threadId);
          }
        }

        const since = (minutes: number) => new Date(Date.now() - minutes * 60_000).toISOString();
        const noCluster = { error: "No cluster attached to this triage. Ask the user to connect a cluster." };

        const tools = {
          get_log_overview: tool({
            description: "Counts of log lines grouped by namespace, pod and level over a recent window. Start here.",
            inputSchema: z.object({ minutes: z.number().describe("Lookback window in minutes, e.g. 60") }),
            execute: async ({ minutes }) => {
              if (!clusterId) return noCluster;
              const { data, error } = await supabase.rpc("log_stats", { p_cluster: clusterId, p_since: since(minutes) });
              if (error) return { error: error.message };
              return { rows: data };
            },
          }),
          search_logs: tool({
            description: "Semantic (RAG) search over warn/error/fatal log lines. Use natural-language queries like 'database connection exhaustion'.",
            inputSchema: z.object({
              query: z.string(),
              minutes: z.number().describe("Lookback window in minutes"),
              limit: z.number().describe("Max results, 10-40"),
            }),
            execute: async ({ query, minutes, limit }) => {
              if (!clusterId) return noCluster;
              const [vec] = await embedTexts([query]);
              const { data, error } = await supabase.rpc("match_logs", {
                p_cluster: clusterId,
                p_embedding: JSON.stringify(vec),
                p_since: since(minutes),
                p_limit: Math.min(Math.max(limit, 1), 50),
              });
              if (error) return { error: error.message };
              return { results: (data ?? []).map((r) => ({ ...r, similarity: Number(r.similarity.toFixed(3)) })) };
            },
          }),
          query_logs: tool({
            description: "Exact filtered log query, newest first. All filters optional (pass null).",
            inputSchema: z.object({
              minutes: z.number(),
              level: z.enum(["debug", "info", "warn", "error", "fatal"]).nullable(),
              namespace: z.string().nullable(),
              pod: z.string().nullable().describe("Substring of pod name"),
              contains: z.string().nullable().describe("Case-insensitive substring of message"),
              limit: z.number(),
            }),
            execute: async ({ minutes, level, namespace, pod, contains, limit }) => {
              if (!clusterId) return noCluster;
              let q = supabase
                .from("log_entries")
                .select("ts, namespace, pod, container, level, message")
                .eq("cluster_id", clusterId)
                .gte("ts", since(minutes))
                .order("ts", { ascending: false })
                .limit(Math.min(Math.max(limit, 1), 100));
              if (level) q = q.eq("level", level);
              if (namespace) q = q.eq("namespace", namespace);
              if (pod) q = q.ilike("pod", `%${pod}%`);
              if (contains) q = q.ilike("message", `%${contains}%`);
              const { data, error } = await q;
              if (error) return { error: error.message };
              return { rows: data };
            },
          }),
        };

        const lovableKey = process.env.LOVABLE_API_KEY;
        if (!lovableKey) return Response.json({ error: "AI is not configured" }, { status: 500 });
        const runIdFetch = createLovableAiGatewayRunIdFetch(getLovableAiGatewayRunId(request));
        const provider = createOpenAI({
          baseURL: "https://ai.gateway.lovable.dev/v1",
          apiKey: lovableKey,
          headers: { "Lovable-API-Key": lovableKey, "X-Lovable-AIG-SDK": "vercel-ai-sdk" },
          fetch: runIdFetch.fetch,
        });

        const result = streamText({
          model: provider.responses(MODEL),
          instructions: `${INSTRUCTIONS}\n\nCurrent time (UTC): ${new Date().toISOString()}`,
          messages: await convertToModelMessages(messages),
          tools,
          stopWhen: isStepCount(50),
          abortSignal: request.signal,
          providerOptions: {
            openai: {
              forceReasoning: true,
              reasoningEffort: "medium",
              reasoningSummary: "auto",
              store: false,
              include: ["reasoning.encrypted_content"],
            },
          },
        });

        const response = result.toUIMessageStreamResponse({
          originalMessages: messages,
          sendReasoning: true,
          onError: (e) => {
            console.error("chat stream error", e);
            return e instanceof Error ? e.message : "The AI request failed";
          },
          onFinish: async ({ responseMessage }) => {
            const { error } = await supabase.from("messages").upsert(
              {
                thread_id: threadId,
                user_id: userId,
                sdk_id: responseMessage.id,
                role: "assistant",
                parts: responseMessage.parts as never,
              },
              { onConflict: "thread_id,sdk_id" },
            );
            if (error) console.error("save assistant message", error);
            await supabase.from("threads").update({ updated_at: new Date().toISOString() }).eq("id", threadId);
          },
        });
        return withLovableAiGatewayRunIdHeader(response, runIdFetch);
      },
    },
  },
});
