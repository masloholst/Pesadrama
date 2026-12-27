-- Extra instructions for the daily open-call search, written in the Flow of the app.
-- The owner reads and writes her own row; the cloud search reads only the text, by the row's secret token.
begin;
create table if not exists public.open_call_prompts (
  user_id uuid primary key default auth.uid() references auth.users (id) on delete cascade,
  token uuid not null unique default gen_random_uuid(),
  prompt text not null default '' check (char_length(prompt) <= 4000),
  updated_at timestamptz not null default now()
);
alter table public.open_call_prompts enable row level security;
drop policy if exists "Own prompt: read" on public.open_call_prompts;
drop policy if exists "Own prompt: add" on public.open_call_prompts;
drop policy if exists "Own prompt: change" on public.open_call_prompts;
create policy "Own prompt: read" on public.open_call_prompts for select to authenticated using ((select auth.uid()) = user_id);
create policy "Own prompt: add" on public.open_call_prompts for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "Own prompt: change" on public.open_call_prompts for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
revoke all on public.open_call_prompts from anon, authenticated;
grant select on public.open_call_prompts to authenticated;
grant insert (user_id, prompt, updated_at), update (prompt, updated_at) on public.open_call_prompts to authenticated;

create or replace function public.open_call_prompt(p_token uuid)
returns text
language sql
stable
security definer
set search_path = ''
as $$ select prompt from public.open_call_prompts where token = p_token $$;
revoke all on function public.open_call_prompt(uuid) from public;
grant execute on function public.open_call_prompt(uuid) to anon, authenticated;
commit;
