-- Pictures from ComfyUI on her computer; pictures kept only when she makes them references
-- (the rest go after a week); and every new picture sent on to her Outfeeder inbox.
-- The Outfeeder address and key are put into public.outfeeder_inbox by hand, not in this file.
begin;
alter table public.daily_images drop constraint if exists daily_images_source_check;
alter table public.daily_images add constraint daily_images_source_check check (source in ('pollinations', 'gemini', 'dreamina', 'cloudflare', 'comfyui'));
alter table public.daily_images add column if not exists kept boolean not null default false;

create extension if not exists pg_net with schema extensions;
create table if not exists public.outfeeder_inbox (
  user_id uuid primary key references auth.users(id) on delete cascade,
  url text not null,
  apikey text not null,
  token uuid not null
);
alter table public.outfeeder_inbox enable row level security;
-- No policies: only the functions below read it.

create or replace function public.send_image_to_outfeeder()
returns trigger language plpgsql security definer set search_path = ''
as $$
declare box public.outfeeder_inbox;
begin
  if new.data is null or new.mime is null then return new; end if;
  select * into box from public.outfeeder_inbox where user_id = new.user_id;
  if box.user_id is null then return new; end if;
  perform net.http_post(
    url := box.url || '/rest/v1/rpc/send_to_visual_inbox',
    body := jsonb_build_object('p_token', box.token, 'p_name', concat('pesadrama-', new.day, '-', new.source, '-', new.theme_id), 'p_mime', new.mime, 'p_data', new.data),
    headers := jsonb_build_object('Content-Type', 'application/json', 'apikey', box.apikey),
    timeout_milliseconds := 30000);
  return new;
end
$$;
drop trigger if exists daily_images_to_outfeeder on public.daily_images;
create trigger daily_images_to_outfeeder after insert or update of data on public.daily_images
  for each row execute function public.send_image_to_outfeeder();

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
  -- A week later only the pictures she made references stay.
  delete from public.daily_images where user_id = owner and not kept and day::date < (now() at time zone 'America/Montevideo')::date - 7;
end
$$;

-- Making a picture a reference keeps it in the gallery and copies it into the theme's references.
create or replace function public.keep_as_reference(p_image bigint, p_theme bigint)
returns void language plpgsql security definer set search_path = ''
as $$
declare img public.daily_images;
begin
  select * into img from public.daily_images where id = p_image and user_id = (select auth.uid());
  if img.id is null or img.data is null then raise exception 'unknown picture'; end if;
  if not exists (select 1 from public.image_themes where id = p_theme and user_id = img.user_id) then raise exception 'unknown theme'; end if;
  if (select count(*) from public.image_references where theme_id = p_theme) >= 12 then raise exception 'This theme already has 12 references.'; end if;
  insert into public.image_references (user_id, theme_id, name, mime, data) values (img.user_id, p_theme, concat('from gallery ', img.day), img.mime, img.data);
  update public.daily_images set kept = true where id = img.id;
end
$$;
revoke all on function public.keep_as_reference(bigint, bigint) from public;
grant execute on function public.keep_as_reference(bigint, bigint) to authenticated;
commit;
