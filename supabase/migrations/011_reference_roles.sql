-- What each reference picture is for (background, character, colour, …), chosen by her; the morning task reads it.
begin;
alter table public.image_references add column if not exists role text not null default '' check (char_length(role) <= 40);
drop policy if exists "Own references: change" on public.image_references;
create policy "Own references: change" on public.image_references for update to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
grant update (role) on public.image_references to authenticated;
create or replace function public.theme_references(p_token uuid, p_theme bigint)
returns jsonb language sql stable security definer set search_path = ''
as $$
  select coalesce(jsonb_agg(jsonb_build_object('name', r.name, 'role', r.role, 'mime', r.mime, 'data', r.data) order by r.id), '[]'::jsonb)
  from public.image_references r join public.open_call_prompts p on p.user_id = r.user_id
  where p.token = p_token and r.theme_id = p_theme
$$;
commit;
