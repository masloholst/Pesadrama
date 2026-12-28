-- Image of the day in several themes: each has its own name, prompt and reference pictures, and its own pictures every morning.
-- Also fixes the reference limit, whose policy read its own table and failed with infinite recursion.
begin;
create table if not exists public.image_themes (
  id bigint generated always as identity primary key,
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name text not null default '' check (char_length(name) <= 100),
  prompt text not null default '' check (char_length(prompt) <= 4000),
  created_at timestamptz not null default now()
);
create index if not exists image_themes_user on public.image_themes (user_id);

-- Counts for the limits, outside the policies of the tables they count.
create or replace function public.my_image_theme_count()
returns bigint language sql stable security definer set search_path = ''
as $$ select count(*) from public.image_themes where user_id = auth.uid() $$;

alter table public.image_themes enable row level security;
drop policy if exists "Own themes: read" on public.image_themes;
drop policy if exists "Own themes: add" on public.image_themes;
drop policy if exists "Own themes: change" on public.image_themes;
drop policy if exists "Own themes: delete" on public.image_themes;
create policy "Own themes: read" on public.image_themes for select to authenticated using ((select auth.uid()) = user_id);
create policy "Own themes: add" on public.image_themes for insert to authenticated with check ((select auth.uid()) = user_id and public.my_image_theme_count() < 12);
create policy "Own themes: change" on public.image_themes for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "Own themes: delete" on public.image_themes for delete to authenticated using ((select auth.uid()) = user_id);
revoke all on public.image_themes from anon, authenticated;
grant select, delete on public.image_themes to authenticated;
grant insert (name, prompt), update (name, prompt) on public.image_themes to authenticated;

-- Her current prompt becomes the first theme.
insert into public.image_themes (user_id, name, prompt)
  select p.user_id, 'Image of the day', p.image_prompt from public.open_call_prompts p
  where not exists (select 1 from public.image_themes t where t.user_id = p.user_id);

alter table public.image_references add column if not exists theme_id bigint references public.image_themes (id) on delete cascade;
update public.image_references r set theme_id = (select min(t.id) from public.image_themes t where t.user_id = r.user_id) where theme_id is null;
alter table public.daily_images add column if not exists theme_id bigint references public.image_themes (id) on delete cascade;
update public.daily_images d set theme_id = (select min(t.id) from public.image_themes t where t.user_id = d.user_id) where theme_id is null;
alter table public.daily_images drop constraint if exists daily_images_user_id_day_source_key;
alter table public.daily_images drop constraint if exists daily_images_user_day_theme_source;
alter table public.daily_images add constraint daily_images_user_day_theme_source unique (user_id, day, theme_id, source);

create or replace function public.my_reference_count(p_theme bigint)
returns bigint language sql stable security definer set search_path = ''
as $$ select count(*) from public.image_references where user_id = auth.uid() and theme_id = p_theme $$;
drop policy if exists "Own references: add" on public.image_references;
create policy "Own references: add" on public.image_references for insert to authenticated with check ((select auth.uid()) = user_id
  and exists (select 1 from public.image_themes t where t.id = theme_id and t.user_id = (select auth.uid()))
  and public.my_reference_count(theme_id) < 12);
revoke insert on public.image_references from authenticated;
grant insert (name, mime, data, theme_id) on public.image_references to authenticated;

-- For the cloud job, by the secret token: her themes, the references of one theme, and saving a picture of a theme.
create or replace function public.image_themes(p_token uuid)
returns jsonb language sql stable security definer set search_path = ''
as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', t.id, 'name', t.name, 'prompt', t.prompt) order by t.id), '[]'::jsonb)
  from public.image_themes t join public.open_call_prompts p on p.user_id = t.user_id
  where p.token = p_token
$$;
create or replace function public.theme_references(p_token uuid, p_theme bigint)
returns jsonb language sql stable security definer set search_path = ''
as $$
  select coalesce(jsonb_agg(jsonb_build_object('name', r.name, 'mime', r.mime, 'data', r.data) order by r.id), '[]'::jsonb)
  from public.image_references r join public.open_call_prompts p on p.user_id = r.user_id
  where p.token = p_token and r.theme_id = p_theme
$$;
drop function if exists public.save_daily_image(uuid, text, text, text, text, text);
create or replace function public.save_theme_image(p_token uuid, p_theme bigint, p_day text, p_source text, p_prompt text, p_mime text default null, p_data text default null)
returns void language plpgsql security definer set search_path = ''
as $$
declare owner uuid;
begin
  select user_id into owner from public.open_call_prompts where token = p_token;
  if owner is null then raise exception 'unknown token'; end if;
  if not exists (select 1 from public.image_themes where id = p_theme and user_id = owner) then raise exception 'unknown theme'; end if;
  insert into public.daily_images (user_id, theme_id, day, source, prompt, mime, data)
    values (owner, p_theme, p_day, p_source, coalesce(p_prompt, ''), nullif(p_mime, ''), nullif(p_data, ''))
    on conflict (user_id, day, theme_id, source) do update set prompt = excluded.prompt, mime = excluded.mime, data = excluded.data, created_at = now();
end
$$;
revoke all on function public.my_image_theme_count() from public;
revoke all on function public.my_reference_count(bigint) from public;
revoke all on function public.image_themes(uuid) from public;
revoke all on function public.theme_references(uuid, bigint) from public;
revoke all on function public.save_theme_image(uuid, bigint, text, text, text, text, text) from public;
grant execute on function public.my_image_theme_count() to authenticated;
grant execute on function public.my_reference_count(bigint) to authenticated;
grant execute on function public.image_themes(uuid) to anon, authenticated;
grant execute on function public.theme_references(uuid, bigint) to anon, authenticated;
grant execute on function public.save_theme_image(uuid, bigint, text, text, text, text, text) to anon, authenticated;
commit;
