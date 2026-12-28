-- The image of the day can also come from Cloudflare Workers AI (FLUX.2 klein), in place of Pollinations.
begin;
alter table public.daily_images drop constraint if exists daily_images_source_check;
alter table public.daily_images add constraint daily_images_source_check check (source in ('pollinations', 'gemini', 'dreamina', 'cloudflare'));
commit;
