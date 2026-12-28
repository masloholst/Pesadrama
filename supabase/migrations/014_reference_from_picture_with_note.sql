-- Making a reference from a made picture also takes her note about what she likes in it.
begin;
drop function if exists public.keep_as_reference(bigint, bigint);
create or replace function public.keep_as_reference(p_image bigint, p_theme bigint, p_role text default '')
returns void language plpgsql security definer set search_path = ''
as $$
declare img public.daily_images;
begin
  select * into img from public.daily_images where id = p_image and user_id = (select auth.uid());
  if img.id is null or img.data is null then raise exception 'unknown picture'; end if;
  if not exists (select 1 from public.image_themes where id = p_theme and user_id = img.user_id) then raise exception 'unknown theme'; end if;
  if (select count(*) from public.image_references where theme_id = p_theme) >= 12 then raise exception 'This theme already has 12 references.'; end if;
  insert into public.image_references (user_id, theme_id, name, role, mime, data)
    values (img.user_id, p_theme, concat('made ', img.day, ' ', img.source), left(btrim(coalesce(p_role, '')), 1000), img.mime, img.data);
  update public.daily_images set kept = true where id = img.id;
end
$$;
revoke all on function public.keep_as_reference(bigint, bigint, text) from public;
grant execute on function public.keep_as_reference(bigint, bigint, text) to authenticated;
commit;
