-- Image of the day: her prompts in her prompt row, and up to three private pictures a day.
-- Only she reads her pictures (signed in); the cloud job adds them by the secret token of her row.
begin;
alter table public.open_call_prompts add column if not exists image_prompt text not null default '' check (char_length(image_prompt) <= 4000);
grant insert (image_prompt), update (image_prompt) on public.open_call_prompts to authenticated;

create table if not exists public.daily_images (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  day text not null check (day ~ '^\d{4}-\d{2}-\d{2}$'),
  source text not null check (source in ('pollinations', 'gemini', 'dreamina')),
  prompt text not null default '' check (char_length(prompt) <= 4000),
  mime text check (mime in ('image/jpeg', 'image/png', 'image/webp')),
  data text check (char_length(data) <= 8000000),
  created_at timestamptz not null default now(),
  unique (user_id, day, source)
);
alter table public.daily_images enable row level security;
drop policy if exists "Own images: read" on public.daily_images;
drop policy if exists "Own images: delete" on public.daily_images;
create policy "Own images: read" on public.daily_images for select to authenticated using ((select auth.uid()) = user_id);
create policy "Own images: delete" on public.daily_images for delete to authenticated using ((select auth.uid()) = user_id);
revoke all on public.daily_images from anon, authenticated;
grant select, delete on public.daily_images to authenticated;

create or replace function public.daily_image_prompt(p_token uuid)
returns text
language sql
stable
security definer
set search_path = ''
as $$ select image_prompt from public.open_call_prompts where token = p_token $$;

-- Saves (or replaces) the picture of one source for a day; data is base64, empty for a prompt only.
create or replace function public.save_daily_image(p_token uuid, p_day text, p_source text, p_prompt text, p_mime text default null, p_data text default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare owner uuid;
begin
  select user_id into owner from public.open_call_prompts where token = p_token;
  if owner is null then raise exception 'unknown token'; end if;
  insert into public.daily_images (user_id, day, source, prompt, mime, data)
    values (owner, p_day, p_source, coalesce(p_prompt, ''), nullif(p_mime, ''), nullif(p_data, ''))
    on conflict (user_id, day, source) do update set prompt = excluded.prompt, mime = excluded.mime, data = excluded.data, created_at = now();
end
$$;
revoke all on function public.daily_image_prompt(uuid) from public;
revoke all on function public.save_daily_image(uuid, text, text, text, text, text) from public;
grant execute on function public.daily_image_prompt(uuid) to anon, authenticated;
grant execute on function public.save_daily_image(uuid, text, text, text, text, text) to anon, authenticated;
commit;
