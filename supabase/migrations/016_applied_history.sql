-- Where she has applied and with which works, so the morning searches do not offer the same places or works again.
-- The app replaces her whole list each time it changes; the searches read it with the prompt token.
begin;
create table if not exists public.applied_history (
  user_id uuid not null references auth.users (id) on delete cascade,
  id text not null check (char_length(id) <= 100),
  day text not null default '' check (char_length(day) <= 10),
  title text not null default '' check (char_length(title) <= 300),
  url text not null default '' check (char_length(url) <= 1000),
  works text not null default '' check (char_length(works) <= 2000),
  status text not null default '' check (char_length(status) <= 20),
  primary key (user_id, id)
);
alter table public.applied_history enable row level security;
drop policy if exists "Own history: read" on public.applied_history;
create policy "Own history: read" on public.applied_history for select to authenticated using ((select auth.uid()) = user_id);
grant select on public.applied_history to authenticated;

create or replace function public.replace_my_applications(p_items jsonb)
returns void language plpgsql security definer set search_path = ''
as $$
declare me uuid := (select auth.uid());
begin
  if me is null then raise exception 'not signed in'; end if;
  if jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) > 2000 then raise exception 'bad list'; end if;
  delete from public.applied_history where user_id = me;
  insert into public.applied_history (user_id, id, day, title, url, works, status)
    select me, left(i->>'id', 100), left(coalesce(i->>'day', ''), 10), left(coalesce(i->>'title', ''), 300), left(coalesce(i->>'url', ''), 1000),
      left(coalesce(i->>'works', ''), 2000), left(coalesce(i->>'status', ''), 20)
    from jsonb_array_elements(p_items) i where coalesce(i->>'id', '') <> ''
    on conflict do nothing;
end
$$;

create or replace function public.applied_history(p_token uuid)
returns jsonb language sql stable security definer set search_path = ''
as $$
  select coalesce(jsonb_agg(jsonb_build_object('day', h.day, 'title', h.title, 'url', h.url, 'works', h.works, 'status', h.status) order by h.day), '[]'::jsonb)
  from public.applied_history h join public.open_call_prompts p on p.user_id = h.user_id
  where p.token = p_token
$$;
revoke all on function public.replace_my_applications(jsonb) from public;
revoke all on function public.applied_history(uuid) from public;
grant execute on function public.replace_my_applications(jsonb) to authenticated;
grant execute on function public.applied_history(uuid) to anon, authenticated;
commit;
