-- Each picture sent on to Outfeeder carries its theme name, which Outfeeder uses as the Visual category.
create or replace function public.send_image_to_outfeeder()
returns trigger language plpgsql security definer set search_path = ''
as $$
declare box public.outfeeder_inbox;
declare theme_name text;
begin
  if new.data is null or new.mime is null then return new; end if;
  select * into box from public.outfeeder_inbox where user_id = new.user_id;
  if box.user_id is null then return new; end if;
  select name into theme_name from public.image_themes where id = new.theme_id;
  perform net.http_post(
    url := box.url || '/rest/v1/rpc/send_to_visual_inbox',
    body := jsonb_build_object('p_token', box.token, 'p_name', concat('pesadrama-', new.day, '-', new.source, '-', new.theme_id), 'p_mime', new.mime, 'p_data', new.data, 'p_category', coalesce(theme_name, '')),
    headers := jsonb_build_object('Content-Type', 'application/json', 'apikey', box.apikey),
    timeout_milliseconds := 30000);
  return new;
end
$$;
