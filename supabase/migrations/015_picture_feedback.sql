-- Her notes under a made picture: what she likes, what not, what to change.
-- The morning task reads the new ones, turns good parts into references and bad parts into the theme's "avoid" list.
begin;
alter table public.daily_images add column if not exists feedback text not null default '' check (char_length(feedback) <= 2000);
alter table public.daily_images add column if not exists feedback_done boolean not null default false;
drop policy if exists "Own images: change" on public.daily_images;
create policy "Own images: change" on public.daily_images for update to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
grant update (feedback, feedback_done) on public.daily_images to authenticated;

alter table public.image_themes add column if not exists avoid text not null default '' check (char_length(avoid) <= 4000);
grant insert (avoid), update (avoid) on public.image_themes to authenticated;

create or replace function public.image_themes(p_token uuid)
returns jsonb language sql stable security definer set search_path = ''
as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', t.id, 'name', t.name, 'prompt', t.prompt, 'avoid', t.avoid) order by t.id), '[]'::jsonb)
  from public.image_themes t join public.open_call_prompts p on p.user_id = t.user_id
  where p.token = p_token
$$;

-- New notes not yet taken into account, with their pictures.
create or replace function public.image_feedback(p_token uuid)
returns jsonb language sql stable security definer set search_path = ''
as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', i.id, 'theme', i.theme_id, 'day', i.day, 'source', i.source, 'prompt', i.prompt,
    'feedback', i.feedback, 'mime', i.mime, 'data', i.data) order by i.id), '[]'::jsonb)
  from public.daily_images i join public.open_call_prompts p on p.user_id = i.user_id
  where p.token = p_token and i.feedback <> '' and not i.feedback_done
$$;

-- Takes one note into account: p_like (what is good in it) makes the picture a reference with that note;
-- p_avoid (what to stop doing) goes on a new line of the theme's avoid list.
create or replace function public.apply_feedback(p_token uuid, p_image bigint, p_like text default '', p_avoid text default '')
returns void language plpgsql security definer set search_path = ''
as $$
declare owner uuid; img public.daily_images;
begin
  select user_id into owner from public.open_call_prompts where token = p_token;
  if owner is null then raise exception 'unknown token'; end if;
  select * into img from public.daily_images where id = p_image and user_id = owner;
  if img.id is null then raise exception 'unknown picture'; end if;
  if btrim(coalesce(p_like, '')) <> '' and img.data is not null and img.theme_id is not null and not img.kept
     and (select count(*) from public.image_references where theme_id = img.theme_id) < 12 then
    insert into public.image_references (user_id, theme_id, name, role, mime, data)
      values (owner, img.theme_id, concat('made ', img.day, ' ', img.source), left(btrim(p_like), 1000), img.mime, img.data);
    update public.daily_images set kept = true where id = img.id;
  end if;
  if btrim(coalesce(p_avoid, '')) <> '' and img.theme_id is not null then
    update public.image_themes set avoid = left(concat_ws(E'\n', nullif(avoid, ''), btrim(p_avoid)), 4000) where id = img.theme_id;
  end if;
  update public.daily_images set feedback_done = true where id = img.id;
end
$$;

-- A new picture in the same place starts without the old note.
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
    on conflict (user_id, day, theme_id, source) do update set prompt = excluded.prompt, mime = excluded.mime, data = excluded.data, created_at = now(),
      feedback = case when public.daily_images.feedback_done then '' else public.daily_images.feedback end, feedback_done = false;
  -- A week later only the pictures she made references stay.
  delete from public.daily_images where user_id = owner and not kept and day::date < (now() at time zone 'America/Montevideo')::date - 7;
end
$$;

revoke all on function public.image_feedback(uuid) from public;
revoke all on function public.apply_feedback(uuid, bigint, text, text) from public;
grant execute on function public.image_feedback(uuid) to anon, authenticated;
grant execute on function public.apply_feedback(uuid, bigint, text, text) to anon, authenticated;
commit;
