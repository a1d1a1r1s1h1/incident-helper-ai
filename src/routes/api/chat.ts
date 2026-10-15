import { createFileRoute } from "@tanstack/react-router";
import { createClient } from "@supabase/supabase-js";
import { createOpenAI } from "@ai-sdk/openai";
import { convertToModelMessages, isStepCount, streamText, tool, type UIMessage } from "ai";
import { z } from "zod";
import type { Database } from "@/integrations/supabase/types";
import { embedTexts } from "@/lib/server/embed";
import { rankHypotheses } from "@/lib/server/rules";
import { ACTIONS, evaluatePolicy } from "@/lib/server/policy";
import {
  createLovableAiGatewayRunIdFetch,
  getLovableAiGatewayRunId,
  withLovableAiGatewayRunIdHeader,
} from "@/lib/server/run-id";

const MODEL = "openai/gpt-6-astra";

const INSTRUCTIONS = `You are incidentGPT, a senior SRE performing first-pass triage on Kubernetes incidents BEFORE the on-call engineer starts.
Your tools read the cluster's ingested container logs. Every log row has a numeric "id".

Grounding rules (strict):
- Never invent pods, errors, timestamps or log ids. Call tools before concluding.
- Cite evidence inline as [log:ID] using ids returned by tools. Every factual claim about the incident needs at least one citation. Citations are verified automatically; fabricated ids are flagged as hallucinations.

Workflow:
1. rank_hypotheses — deterministic rules produce ranked, explainable root-cause candidates. Always start here.
2. get_log_overview, search_logs (semantic RAG) and query_logs (exact filters) to confirm, revise or reject the top hypotheses and build a timeline.
3. If a remediation is clearly warranted, call propose_remediation ONCE with the single best action from the closed catalogue (restart_pod, rollback_deployment, scale_replicas), citing evidence ids. A fail-closed policy gate checks it and a human must approve; nothing is executed automatically. Never propose actions in protected namespaces.

Respond in markdown with these sections:
## TL;DR — what is broken and the most likely root cause, with confidence (High/Medium/Low).
## Ranked hypotheses — numbered, each with rule score, your verdict (confirmed / revised / rejected) and citations.
## Impact
## Timeline — oldest first, UTC times, pod names, citations.
## Probable root cause — reasoning chain with citations.
## Proposed remediation — the bounded action (or "none"), plus manual next steps with kubectl.
## Open questions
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

        async function checkPolicy(input: { action: string; namespace: string; target: string; replicas: number | null; evidence_ids: number[] }) {
          const ids = [...new Set(input.evidence_ids.map(Number).filter(Number.isFinite))];
          const known = new Set<number>();
          if (clusterId && ids.length) {
            const { data } = await supabase.from("log_entries").select("id").eq("cluster_id", clusterId).in("id", ids);
            for (const r of data ?? []) known.add(r.id);
          }
          return evaluatePolicy({ action: input.action, namespace: input.namespace, target: input.target, replicas: input.replicas, evidenceIds: ids, knownEvidenceIds: known });
        }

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
          rank_hypotheses: tool({
            description: "Run deterministic correlation rules (OOMKill, CrashLoop, DB pool exhaustion, upstream timeouts, recent deploy, connection refused) over recent warn/error logs. Returns ranked, explainable hypotheses with evidence ids.",
            inputSchema: z.object({ minutes: z.number().describe("Lookback window in minutes") }),
            execute: async ({ minutes }) => {
              if (!clusterId) return noCluster;
              const { data, error } = await supabase
                .from("log_entries")
                .select("id, ts, namespace, pod, level, message")
                .eq("cluster_id", clusterId)
                .gte("ts", since(minutes))
                .in("level", ["warn", "error", "fatal"])
                .order("ts", { ascending: true })
                .limit(2000);
              if (error) return { error: error.message };
              return { hypotheses: rankHypotheses(data ?? []) };
            },
          }),
          propose_remediation: tool({
            description: "Propose ONE bounded remediation from the closed catalogue. A fail-closed policy gate validates it; a human must approve. Approval records a dry-run with the exact kubectl command; nothing runs automatically.",
            inputSchema: z.object({
              action: z.enum(ACTIONS),
              namespace: z.string(),
              target: z.string().describe("Pod name for restart_pod, deployment name otherwise"),
              replicas: z.number().nullable().describe("Only for scale_replicas, else null"),
              rationale: z.string(),
              evidence_ids: z.array(z.number()),
            }),
            needsApproval: async (input) => (await checkPolicy(input)).allowed,
            execute: async (input) => {
              const policy = await checkPolicy(input);
              if (!policy.allowed) return { status: "blocked_by_policy", policy };
              const { error } = await supabase.from("remediations").insert({
                user_id: userId,
                thread_id: threadId,
                cluster_id: clusterId,
                action: input.action,
                namespace: input.namespace,
                target: input.target,
                params: { replicas: input.replicas },
                rationale: input.rationale,
                evidence_ids: input.evidence_ids,
                policy_result: policy as never,
              });
              if (error) return { error: error.message };
              return { status: "approved_dry_run", kubectl: policy.kubectl, policy };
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
                .select("id, ts, namespace, pod, container, level, message")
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
