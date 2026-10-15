create extension if not exists vector with schema extensions;

create table public.clusters (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null,
  name text not null,
  ingest_token text not null unique default encode(extensions.gen_random_bytes(24),'hex'),
  created_at timestamptz not null default now()
);
grant select, insert, update, delete on public.clusters to authenticated;
grant all on public.clusters to service_role;
alter table public.clusters enable row level security;
create policy "own clusters" on public.clusters for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());

create table public.log_entries (
  id bigint generated always as identity primary key,
  cluster_id uuid not null references public.clusters(id) on delete cascade,
  user_id uuid not null,
  ts timestamptz not null default now(),
  namespace text,
  pod text,
  container text,
  level text not null default 'info',
  message text not null,
  embedding extensions.vector(768)
);
create index on public.log_entries (cluster_id, ts desc);
create index on public.log_entries using hnsw (embedding extensions.vector_cosine_ops);
grant select, delete on public.log_entries to authenticated;
grant all on public.log_entries to service_role;
alter table public.log_entries enable row level security;
create policy "own logs read" on public.log_entries for select to authenticated using (user_id = auth.uid());
create policy "own logs delete" on public.log_entries for delete to authenticated using (user_id = auth.uid());

create table public.threads (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null,
  cluster_id uuid references public.clusters(id) on delete set null,
  title text not null default 'New triage',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
grant select, insert, update, delete on public.threads to authenticated;
grant all on public.threads to service_role;
alter table public.threads enable row level security;
create policy "own threads" on public.threads for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());

create table public.messages (
  id uuid primary key default gen_random_uuid(),
  thread_id uuid not null references public.threads(id) on delete cascade,
  user_id uuid not null,
  sdk_id text not null,
  role text not null,
  parts jsonb not null,
  created_at timestamptz not null default now(),
  unique (thread_id, sdk_id)
);
grant select, insert, update, delete on public.messages to authenticated;
grant all on public.messages to service_role;
alter table public.messages enable row level security;
create policy "own messages" on public.messages for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());

create or replace function public.match_logs(p_cluster uuid, p_embedding extensions.vector(768), p_since timestamptz, p_limit int)
returns table (id bigint, ts timestamptz, namespace text, pod text, container text, level text, message text, similarity float)
language sql stable security invoker set search_path = public, extensions as $$
  select l.id, l.ts, l.namespace, l.pod, l.container, l.level, l.message, 1 - (l.embedding <=> p_embedding) as similarity
  from public.log_entries l
  where l.cluster_id = p_cluster and l.embedding is not null and l.ts >= p_since
  order by l.embedding <=> p_embedding
  limit p_limit;
$$;
grant execute on function public.match_logs to authenticated;

create or replace function public.log_stats(p_cluster uuid, p_since timestamptz)
returns table (namespace text, pod text, level text, count bigint, last_seen timestamptz)
language sql stable security invoker set search_path = public as $$
  select namespace, pod, level, count(*), max(ts) from public.log_entries
  where cluster_id = p_cluster and ts >= p_since
  group by namespace, pod, level order by count(*) desc limit 100;
$$;
grant execute on function public.log_stats to authenticated;