-- Her notes under each reference may be long sentences, not one word.
begin;
alter table public.image_references drop constraint if exists image_references_role_check;
alter table public.image_references add constraint image_references_role_check check (char_length(role) <= 1000);
commit;
