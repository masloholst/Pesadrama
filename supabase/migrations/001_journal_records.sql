-- PesaDrama cloud storage.
-- One document table: the app syncs whole records (messages, tags, settings) and
-- derives everything else locally, so the same model can move to another backend as is.

create table if not exists public.journal_records (
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  collection text not null check (collection in ('messages', 'tags', 'settings')),
  id text not null check (char_length(id) between 1 and 100),
  data jsonb check (data is null or pg_column_size(data) <= 32768),
  deleted boolean not null default false,
  -- Client time of the change in ms; conflicts are resolved by the newest one.
  changed_at bigint not null,
  -- Server time of the write; clients pull everything after their last seen value.
  server_updated_at timestamptz not null default clock_timestamp(),
  primary key (user_id, collection, id),
  check (deleted or data is not null)
);

create index if not exists journal_records_pull_idx
  on public.journal_records (user_id, server_updated_at);

-- Last write wins: an older copy never overwrites a newer one, and server time is set by the server.
create or replace function public.journal_records_before_write()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'UPDATE' and new.changed_at < old.changed_at then
    return null;
  end if;
  new.server_updated_at := clock_timestamp();
  return new;
end;
$$;

drop trigger if exists journal_records_before_write on public.journal_records;
create trigger journal_records_before_write
  before insert or update on public.journal_records
  for each row execute function public.journal_records_before_write();

-- Every user sees and changes only their own rows.
alter table public.journal_records enable row level security;

drop policy if exists "journal_records_owner_all" on public.journal_records;
create policy "journal_records_owner_all" on public.journal_records
  for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

revoke all on public.journal_records from anon;
grant select, insert, update, delete on public.journal_records to authenticated;
