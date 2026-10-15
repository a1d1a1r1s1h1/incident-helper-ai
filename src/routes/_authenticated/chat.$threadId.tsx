import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useChat } from "@ai-sdk/react";
import { DefaultChatTransport, lastAssistantMessageIsCompleteWithApprovalResponses, type UIMessage } from "ai";
import { useEffect, useRef } from "react";
import { toast } from "sonner";
import { Database, FileSearch, ListFilter, ShieldCheck, Scale } from "lucide-react";
import { CitationSummary, collectEvidenceIds, HypothesesCard, RemediationCard, linkCitations } from "@/components/triage-cards";
import { supabase } from "@/integrations/supabase/client";
import { Conversation, ConversationContent, ConversationScrollButton } from "@/components/ai-elements/conversation";
import { Message, MessageContent, MessageResponse } from "@/components/ai-elements/message";
import { PromptInput, PromptInputFooter, PromptInputSubmit, PromptInputTextarea } from "@/components/ai-elements/prompt-input";
import { Tool, ToolContent, ToolHeader, ToolInput, ToolOutput } from "@/components/ai-elements/tool";
import { Reasoning, ReasoningContent, ReasoningTrigger } from "@/components/ai-elements/reasoning";
import { Shimmer } from "@/components/ai-elements/shimmer";
import { Button } from "@/components/ui/button";
import logo from "@/assets/logo.png";

export const Route = createFileRoute("/_authenticated/chat/$threadId")({
  head: () => ({
    meta: [
      { title: "Triage — incidentGPT" },
      { name: "description", content: "AI-driven incident triage over your Kubernetes logs." },
      { property: "og:title", content: "Triage — incidentGPT" },
      { property: "og:description", content: "AI-driven incident triage over your Kubernetes logs." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: ThreadPage,
});

function ThreadPage() {
  const { threadId } = Route.useParams();
  const thread = useQuery({
    queryKey: ["thread", threadId],
    queryFn: async () => {
      const [{ data: t, error }, { data: msgs, error: mErr }] = await Promise.all([
        supabase.from("threads").select("id, title, cluster_id, clusters(name)").eq("id", threadId).maybeSingle(),
        supabase.from("messages").select("sdk_id, role, parts").eq("thread_id", threadId).order("created_at"),
      ]);
      if (error) throw error;
      if (mErr) throw mErr;
      const messages: UIMessage[] = (msgs ?? []).map((m) => ({
        id: m.sdk_id,
        role: m.role as UIMessage["role"],
        parts: m.parts as UIMessage["parts"],
      }));
      return { thread: t, messages };
    },
    staleTime: Infinity,
  });

  if (thread.isLoading) return <div className="p-8 font-mono text-sm text-muted-foreground">loading triage…</div>;
  if (!thread.data?.thread) return <div className="p-8 text-muted-foreground">Triage not found.</div>;
  const clusterName = (thread.data.thread.clusters as { name: string } | null)?.name ?? null;
  return <ChatWindow key={threadId} threadId={threadId} initial={thread.data.messages} clusterName={clusterName} />;
}

const toolMeta: Record<string, { label: string; icon: typeof Database }> = {
  get_log_overview: { label: "Log overview", icon: Database },
  search_logs: { label: "Semantic log search", icon: FileSearch },
  query_logs: { label: "Filtered log query", icon: ListFilter },
  rank_hypotheses: { label: "Rule-based hypotheses", icon: Scale },
  propose_remediation: { label: "Bounded remediation", icon: ShieldCheck },
};

const quick = [
  "Triage the last 30 minutes. What's broken and why?",
  "Build a timeline of errors in the last hour.",
  "Which pods are restarting or crashlooping?",
];

function ChatWindow({ threadId, initial, clusterName }: { threadId: string; initial: UIMessage[]; clusterName: string | null }) {
  const qc = useQueryClient();
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const { messages, sendMessage, status, stop, addToolApprovalResponse } = useChat({
    sendAutomaticallyWhen: lastAssistantMessageIsCompleteWithApprovalResponses,
    id: threadId,
    messages: initial,
    transport: new DefaultChatTransport({
      api: "/api/chat",
      body: { threadId },
      headers: async (): Promise<Record<string, string>> => {
        const { data } = await supabase.auth.getSession();
        return { Authorization: `Bearer ${data.session?.access_token ?? ""}` };
      },
    }),
    onError: (e) => toast.error(e.message || "Request failed"),
    onFinish: () => {
      qc.invalidateQueries({ queryKey: ["threads"] });
      qc.setQueryData(["thread", threadId], undefined);
    },
  });
  const busy = status === "submitted" || status === "streaming";
  const evidenceIds = collectEvidenceIds(messages);

  useEffect(() => {
    if (!busy) inputRef.current?.focus();
  }, [busy]);

  const send = (text: string) => {
    if (!text.trim() || busy) return;
    sendMessage({ text });
  };

  return (
    <div className="flex h-full flex-col">
      <div className="flex items-center justify-between border-b px-6 py-3">
        <div className="font-mono text-xs text-muted-foreground">
          cluster: <span className="text-primary">{clusterName ?? "none"}</span>
        </div>
      </div>
      <Conversation className="flex-1">
        <ConversationContent className="mx-auto w-full max-w-3xl">
          {messages.length === 0 && (
            <div className="flex flex-col items-center py-16 text-center">
              <img src={logo} alt="" width={64} height={64} className="size-16" />
              <h2 className="mt-4 text-2xl font-bold">Ready to triage</h2>
              <p className="mt-2 max-w-md text-sm text-muted-foreground">
                I'll read your cluster's logs and hand you a cited root-cause analysis.
              </p>
              <div className="mt-6 flex flex-col gap-2">
                {quick.map((q) => (
                  <Button key={q} variant="outline" className="justify-start" onClick={() => send(q)}>{q}</Button>
                ))}
              </div>
            </div>
          )}
          {messages.map((m) => (
            <Message key={m.id} from={m.role}>
              <MessageContent>
                {m.parts.map((p, i) => {
                  if (p.type === "text") {
                    return m.role === "assistant" ? (
                      <div key={i}>
                        <MessageResponse>{linkCitations(p.text, evidenceIds)}</MessageResponse>
                        {status !== "streaming" && <CitationSummary text={p.text} known={evidenceIds} />}
                      </div>
                    ) : <span key={i}>{p.text}</span>;
                  }
                  if (p.type === "reasoning") {
                    return (
                      <Reasoning key={i} isStreaming={status === "streaming" && i === m.parts.length - 1} defaultOpen={false}>
                        <ReasoningTrigger />
                        <ReasoningContent>{p.text}</ReasoningContent>
                      </Reasoning>
                    );
                  }
                  if (p.type.startsWith("tool-")) {
                    const tp = p as Extract<UIMessage["parts"][number], { type: `tool-${string}` }> & {
                      state: never; input: unknown; output: unknown; errorText?: string;
                    };
                    const name = p.type.slice(5);
                    const meta = toolMeta[name];
                    const Icon = meta?.icon ?? Database;
                    const approval = (p as { approval?: { id: string } }).approval;
                    return (
                      <div key={i} className="space-y-2">
                      <Tool defaultOpen={false}>
                        <ToolHeader type={tp.type as never} state={tp.state} title={meta?.label ?? name} icon={<Icon className="size-4 text-primary" />} />
                        <ToolContent>
                          <ToolInput input={tp.input} />
                          <ToolOutput output={tp.output as never} errorText={tp.errorText} />
                        </ToolContent>
                      </Tool>
                      {name === "rank_hypotheses" && tp.state === ("output-available" as never) && <HypothesesCard output={tp.output} />}
                      {name === "propose_remediation" && (
                        <RemediationCard
                          input={tp.input}
                          output={tp.output}
                          state={tp.state as string}
                          onDecide={approval ? (approved) => addToolApprovalResponse({ id: approval.id, approved }) : undefined}
                        />
                      )}
                      </div>
                    );
                  }
                  return null;
                })}
              </MessageContent>
            </Message>
          ))}
          {status === "submitted" && (
            <Message from="assistant">
              <MessageContent><Shimmer>Reading logs…</Shimmer></MessageContent>
            </Message>
          )}
        </ConversationContent>
        <ConversationScrollButton />
      </Conversation>
      <div className="mx-auto w-full max-w-3xl px-4 pb-4">
        <PromptInput onSubmit={(msg) => send(msg.text ?? "")}>
          <PromptInputTextarea ref={inputRef} autoFocus placeholder="Ask about the incident…" />
          <PromptInputFooter className="justify-end">
            <PromptInputSubmit status={status} onStop={stop} />
          </PromptInputFooter>
        </PromptInput>
      </div>
    </div>
  );
}
