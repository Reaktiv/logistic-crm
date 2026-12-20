-- Access rules + Realtime.
--   * anon: no access at all.
--   * authenticated (the single shared account today): full read/write.
--   * Realtime channel "crm" is PRIVATE: only signed-in clients may join,
--     send typing broadcasts / presence, and receive database broadcasts.

-- ---------------------------------------------------------------------------
-- Grants
-- ---------------------------------------------------------------------------
revoke all on all tables in schema public from anon, public;
revoke all on all functions in schema public from anon, public;
revoke all on all sequences in schema public from anon, public;

grant usage on schema public to authenticated, service_role;
grant select, insert, update, delete on all tables in schema public to authenticated, service_role;
grant execute on all functions in schema public to authenticated, service_role;

-- Objects created by later migrations stay closed to anon as well.
alter default privileges in schema public revoke all on tables from anon, public;
-- (Functions are executable by PUBLIC by default in Postgres and that cannot be changed
--  per schema: every later migration that adds a function must revoke it explicitly.)
alter default privileges in schema public revoke all on functions from anon;
alter default privileges in schema public grant select, insert, update, delete on tables to authenticated, service_role;
alter default privileges in schema public grant execute on functions to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- Row Level Security: authenticated = full access, anon = nothing
-- ---------------------------------------------------------------------------
do $$
declare
  t text;
begin
  foreach t in array array['settings', 'dispatchers', 'companies', 'drivers', 'loads',
                           'driver_status_log', 'load_log']
  loop
    execute format('alter table public.%I enable row level security', t);
    execute format(
      'create policy "authenticated full access" on public.%I for all to authenticated using (true) with check (true)', t);
  end loop;
end $$;

-- ---------------------------------------------------------------------------
-- Realtime authorization (private channel "crm")
-- ---------------------------------------------------------------------------
create policy "crm: authenticated can receive"
  on realtime.messages for select to authenticated
  using (realtime.topic() = 'crm');

create policy "crm: authenticated can send"
  on realtime.messages for insert to authenticated
  with check (realtime.topic() = 'crm');

-- ---------------------------------------------------------------------------
-- Broadcast from Database: every committed row change is pushed to all screens.
-- Client receives { table, operation, record, old_record } on topic "crm",
-- event = INSERT | UPDATE | DELETE.
-- ---------------------------------------------------------------------------
create function public.broadcast_row_change() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform realtime.broadcast_changes(
    'crm',            -- topic
    tg_op,            -- event
    tg_op,            -- operation
    tg_table_name,
    tg_table_schema,
    new,
    old
  );
  return null;
end $$;

create trigger drivers_broadcast after insert or update or delete on public.drivers
  for each row execute function public.broadcast_row_change();
create trigger loads_broadcast after insert or update or delete on public.loads
  for each row execute function public.broadcast_row_change();
create trigger companies_broadcast after insert or update or delete on public.companies
  for each row execute function public.broadcast_row_change();
create trigger dispatchers_broadcast after insert or update or delete on public.dispatchers
  for each row execute function public.broadcast_row_change();
create trigger settings_broadcast after insert or update or delete on public.settings
  for each row execute function public.broadcast_row_change();
