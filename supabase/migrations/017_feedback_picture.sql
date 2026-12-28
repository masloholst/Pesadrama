-- A picture she adds to her note under a made picture (pasted or uploaded), to show what she means.
begin;
alter table public.daily_images add column if not exists feedback_image text not null default '' check (char_length(feedback_image) <= 4000000);
grant update (feedback_image) on public.daily_images to authenticated;
create or replace function public.image_feedback(p_token uuid)
returns jsonb language sql stable security definer set search_path = ''
as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', i.id, 'theme', i.theme_id, 'day', i.day, 'source', i.source, 'prompt', i.prompt,
    'feedback', i.feedback, 'feedback_image', i.feedback_image, 'mime', i.mime, 'data', i.data) order by i.id), '[]'::jsonb)
  from public.daily_images i join public.open_call_prompts p on p.user_id = i.user_id
  where p.token = p_token and (i.feedback <> '' or i.feedback_image <> '') and not i.feedback_done
$$;
commit;
