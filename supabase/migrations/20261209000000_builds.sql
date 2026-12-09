create table public.builds (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  version integer not null default 1 check (version >= 1),
  build jsonb not null check (jsonb_typeof(build) = 'object'),
  created_at timestamptz not null default now()
);

create index builds_owner_created_idx on public.builds (user_id, created_at);
alter table public.builds enable row level security;

revoke all on public.builds from anon, authenticated;
grant select, insert, update, delete on public.builds to authenticated;

create policy builds_read on public.builds for select to authenticated using ((select auth.uid()) = user_id);
create policy builds_create on public.builds for insert to authenticated with check ((select auth.uid()) = user_id);
create policy builds_update on public.builds for update to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy builds_delete on public.builds for delete to authenticated using ((select auth.uid()) = user_id);
