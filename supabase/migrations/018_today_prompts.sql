-- The prompts the morning task wrote for today's pictures, so the ComfyUI run on her computer can use them too.
create or replace function public.theme_prompts_today(p_token uuid, p_day text)
returns jsonb language sql stable security definer set search_path = ''
as $$
  select coalesce(jsonb_agg(jsonb_build_object('theme', i.theme_id, 'source', i.source, 'prompt', i.prompt) order by i.theme_id, i.source), '[]'::jsonb)
  from public.daily_images i join public.open_call_prompts p on p.user_id = i.user_id
  where p.token = p_token and i.day = p_day and i.prompt <> ''
$$;
grant execute on function public.theme_prompts_today(uuid, text) to anon, authenticated;
