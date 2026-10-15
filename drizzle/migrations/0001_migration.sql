create table public.remediations (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null,
  thread_id uuid not null references public.threads(id) on delete cascade,
  cluster_id uuid references public.clusters(id) on delete set null,
  action text not null,
  namespace text not null,
  target text not null,
  params jsonb not null default '{}'::jsonb,
  rationale text,
  evidence_ids bigint[] not null default '{}',
  policy_result jsonb not null,
  status text not null default 'approved_dry_run',
  created_at timestamptz not null default now()
);
grant select, insert on public.remediations to authenticated;
grant all on public.remediations to service_role;
alter table public.remediations enable row level security;
create policy "own remediations read" on public.remediations for select to authenticated using (user_id = auth.uid());
create policy "own remediations insert" on public.remediations for insert to authenticated with check (user_id = auth.uid());