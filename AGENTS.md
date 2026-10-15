<!-- LOVABLE:BEGIN -->
> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Avoid rewriting
> published git history — force pushing, or rebasing/amending/squashing commits
> that are already pushed — as it rewrites history on Lovable's side and the
> user will likely lose their project history.
>
> Commits you push to the connected branch sync back to Lovable and show up in
> the editor, so keep the branch in a working state.
<!-- LOVABLE:END -->

# AGENTS.md

- Log ingestion goes through `/api/public/ingest`, authenticated by a per-cluster ingest token; inserts use the admin client server-side because users have no insert grant on log_entries.
- Only warn/error/fatal log lines are embedded (pgvector, 768 dims), which keeps embedding costs bounded while still powering RAG search.
- The chat agent lives in `/api/chat` (streaming, tool-calling); it verifies the user's bearer token and queries logs as that user under RLS.
- Deterministic rules (`src/lib/server/rules.ts`) rank hypotheses before LLM reasoning, so diagnosis stays explainable and testable without AI.
- Remediation is a closed catalogue gated by a fail-closed policy (`src/lib/server/policy.ts`) plus human approval; approval only records a dry run with a kubectl command — the app never touches the cluster.
- The model cites evidence as `[log:ID]`; the UI verifies each id against real tool outputs and flags unknown ids as hallucinations.
- Threads and messages are stored in the database per user; each thread has its own `/chat/$threadId` page.
- tsconfig turns off exactOptionalPropertyTypes / noPropertyAccessFromIndexSignature / noImplicitReturns so the installed AI Elements components compile.
- The external FastAPI backend is authoritative for incidents/RCA/telemetry/remediation; ops pages (`/dashboard`, `/incidents`, `/infrastructure`) render proposed types from `src/lib/incidentgpt/contracts.ts` via `useViewData`, which is the single integration point Claude Code replaces — so no competing backend logic lives here.
- Fixtures (`src/lib/incidentgpt/fixtures.ts`) render only when demo mode is explicitly enabled (`VITE_INCIDENTGPT_FIXTURES` or `?fixtures=1`) and are always badged; live mode never falls back to them.
