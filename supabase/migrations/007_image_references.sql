-- Reference pictures for the image of the day: only she sees them (signed in); the cloud job reads them by the secret token of her row.
begin;
create table if not exists public.image_references (
  id bigint generated always as identity primary key,
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name text not null default '' check (char_length(name) <= 200),
  mime text not null check (mime in ('image/jpeg', 'image/png', 'image/webp')),
  data text not null check (char_length(data) <= 3000000),
  created_at timestamptz not null default now()
);
create index if not exists image_references_user on public.image_references (user_id);
alter table public.image_references enable row level security;
drop policy if exists "Own references: read" on public.image_references;
drop policy if exists "Own references: add" on public.image_references;
drop policy if exists "Own references: delete" on public.image_references;
create policy "Own references: read" on public.image_references for select to authenticated using ((select auth.uid()) = user_id);
create policy "Own references: add" on public.image_references for insert to authenticated with check ((select auth.uid()) = user_id
  and (select count(*) from public.image_references r where r.user_id = (select auth.uid())) < 12);
create policy "Own references: delete" on public.image_references for delete to authenticated using ((select auth.uid()) = user_id);
revoke all on public.image_references from anon, authenticated;
grant select, delete on public.image_references to authenticated;
grant insert (name, mime, data) on public.image_references to authenticated;

-- Her references as a JSON array of {name, mime, data}, oldest first.
create or replace function public.image_references(p_token uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(jsonb_agg(jsonb_build_object('name', r.name, 'mime', r.mime, 'data', r.data) order by r.id), '[]'::jsonb)
  from public.image_references r join public.open_call_prompts p on p.user_id = r.user_id
  where p.token = p_token
$$;
revoke all on function public.image_references(uuid) from public;
grant execute on function public.image_references(uuid) to anon, authenticated;
commit;
