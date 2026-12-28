-- Daily prompts: she writes what to look for or do; every morning the cloud job does it and saves a private text answer for the day.
begin;
create table if not exists public.daily_prompts (
  id bigint generated always as identity primary key,
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name text not null default '' check (char_length(name) <= 100),
  prompt text not null default '' check (char_length(prompt) <= 4000),
  created_at timestamptz not null default now()
);
create index if not exists daily_prompts_user on public.daily_prompts (user_id);

create table if not exists public.daily_prompt_results (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  prompt_id bigint not null references public.daily_prompts (id) on delete cascade,
  day text not null check (day ~ '^\d{4}-\d{2}-\d{2}$'),
  result text not null default '' check (char_length(result) <= 20000),
  created_at timestamptz not null default now(),
  unique (prompt_id, day)
);
create index if not exists daily_prompt_results_user_day on public.daily_prompt_results (user_id, day);

create or replace function public.my_daily_prompt_count()
returns bigint language sql stable security definer set search_path = ''
as $$ select count(*) from public.daily_prompts where user_id = auth.uid() $$;

alter table public.daily_prompts enable row level security;
drop policy if exists "Own prompts: read" on public.daily_prompts;
drop policy if exists "Own prompts: add" on public.daily_prompts;
drop policy if exists "Own prompts: change" on public.daily_prompts;
drop policy if exists "Own prompts: delete" on public.daily_prompts;
create policy "Own prompts: read" on public.daily_prompts for select to authenticated using ((select auth.uid()) = user_id);
create policy "Own prompts: add" on public.daily_prompts for insert to authenticated with check ((select auth.uid()) = user_id and public.my_daily_prompt_count() < 12);
create policy "Own prompts: change" on public.daily_prompts for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "Own prompts: delete" on public.daily_prompts for delete to authenticated using ((select auth.uid()) = user_id);
revoke all on public.daily_prompts from anon, authenticated;
grant select, delete on public.daily_prompts to authenticated;
grant insert (name, prompt), update (name, prompt) on public.daily_prompts to authenticated;

alter table public.daily_prompt_results enable row level security;
drop policy if exists "Own results: read" on public.daily_prompt_results;
drop policy if exists "Own results: delete" on public.daily_prompt_results;
create policy "Own results: read" on public.daily_prompt_results for select to authenticated using ((select auth.uid()) = user_id);
create policy "Own results: delete" on public.daily_prompt_results for delete to authenticated using ((select auth.uid()) = user_id);
revoke all on public.daily_prompt_results from anon, authenticated;
grant select, delete on public.daily_prompt_results to authenticated;

-- For the cloud job, by the secret token of her row: her prompts, and saving the answer of one prompt for a day.
create or replace function public.daily_prompts(p_token uuid)
returns jsonb language sql stable security definer set search_path = ''
as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', d.id, 'name', d.name, 'prompt', d.prompt) order by d.id), '[]'::jsonb)
  from public.daily_prompts d join public.open_call_prompts p on p.user_id = d.user_id
  where p.token = p_token
$$;
create or replace function public.save_prompt_result(p_token uuid, p_prompt bigint, p_day text, p_result text)
returns void language plpgsql security definer set search_path = ''
as $$
declare owner uuid;
begin
  select user_id into owner from public.open_call_prompts where token = p_token;
  if owner is null then raise exception 'unknown token'; end if;
  if not exists (select 1 from public.daily_prompts where id = p_prompt and user_id = owner) then raise exception 'unknown prompt'; end if;
  insert into public.daily_prompt_results (user_id, prompt_id, day, result) values (owner, p_prompt, p_day, coalesce(p_result, ''))
    on conflict (prompt_id, day) do update set result = excluded.result, created_at = now();
end
$$;
revoke all on function public.my_daily_prompt_count() from public;
revoke all on function public.daily_prompts(uuid) from public;
revoke all on function public.save_prompt_result(uuid, bigint, text, text) from public;
grant execute on function public.my_daily_prompt_count() to authenticated;
grant execute on function public.daily_prompts(uuid) to anon, authenticated;
grant execute on function public.save_prompt_result(uuid, bigint, text, text) to anon, authenticated;
commit;
