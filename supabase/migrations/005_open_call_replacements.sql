-- Replace requests from Flow: the day and why the call did not fit.
-- The owner adds them; the cloud search reads the open ones by the secret token of her prompt row,
-- marks each one done, and may add the reason to her instructions as a new rule.
begin;
create table if not exists public.open_call_replacements (
  id bigint generated always as identity primary key,
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  day text not null check (day ~ '^\d{4}-\d{2}-\d{2}$'),
  reason text not null default '' check (char_length(reason) <= 1000),
  created_at timestamptz not null default now(),
  done_at timestamptz
);
alter table public.open_call_replacements enable row level security;
drop policy if exists "Own replacements: read" on public.open_call_replacements;
drop policy if exists "Own replacements: add" on public.open_call_replacements;
create policy "Own replacements: read" on public.open_call_replacements for select to authenticated using ((select auth.uid()) = user_id);
create policy "Own replacements: add" on public.open_call_replacements for insert to authenticated with check ((select auth.uid()) = user_id);
revoke all on public.open_call_replacements from anon, authenticated;
grant select on public.open_call_replacements to authenticated;
grant insert (user_id, day, reason) on public.open_call_replacements to authenticated;

-- Open requests of the owner of the token, oldest first.
create or replace function public.open_call_pending(p_token uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', r.id, 'day', r.day, 'reason', r.reason) order by r.id), '[]'::jsonb)
  from public.open_call_replacements r
  join public.open_call_prompts p on p.user_id = r.user_id
  where p.token = p_token and r.done_at is null
$$;

-- Marks a request done; a non-empty rule is added as a new line of her instructions.
create or replace function public.open_call_resolve(p_token uuid, p_id bigint, p_rule text default '')
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare owner uuid;
begin
  select user_id into owner from public.open_call_prompts where token = p_token;
  if owner is null then raise exception 'unknown token'; end if;
  update public.open_call_replacements set done_at = now() where id = p_id and user_id = owner and done_at is null;
  if coalesce(btrim(p_rule), '') <> '' then
    update public.open_call_prompts
      set prompt = left(btrim(prompt || E'\n- ' || left(btrim(p_rule), 300)), 4000), updated_at = now()
      where user_id = owner;
  end if;
end
$$;
revoke all on function public.open_call_pending(uuid) from public;
revoke all on function public.open_call_resolve(uuid, bigint, text) from public;
grant execute on function public.open_call_pending(uuid) to anon, authenticated;
grant execute on function public.open_call_resolve(uuid, bigint, text) to anon, authenticated;
commit;
