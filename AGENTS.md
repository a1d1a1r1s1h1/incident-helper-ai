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
- Threads and messages are stored in the database per user; each thread has its own `/chat/$threadId` page.
- tsconfig turns off exactOptionalPropertyTypes / noPropertyAccessFromIndexSignature / noImplicitReturns so the installed AI Elements components compile.
