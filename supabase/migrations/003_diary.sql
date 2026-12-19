-- Diary: one record per day, id = YYYY-MM-DD, data = { id, lines: [five strings] }.
begin;
alter table public.journal_records drop constraint if exists journal_records_collection_check;
alter table public.journal_records add constraint journal_records_collection_check
  check (collection in ('messages', 'tags', 'settings', 'diary'));
commit;
