-- A driver cannot be on two loads at once: an unfinished load must end before the driver's next pickup.
-- (Ending exactly at the next pickup is fine.) The form shows this while typing; this is the guarantee,
-- also for the bot and for two dispatchers booking the same driver at the same moment.
-- Checked only when the driver or the times change, or a load is reopened, so overlaps that already
-- exist can still be edited, cancelled, and moved along by the status job.
create function public.loads_no_overlap() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  o public.loads;
begin
  if new.status not in ('booked', 'in_transit') then
    return null;
  end if;
  if tg_op = 'UPDATE' and old.status in ('booked', 'in_transit')
     and (new.driver_id, new.pickup_at, new.dropoff_at) is not distinct from (old.driver_id, old.pickup_at, old.dropoff_at) then
    return null;
  end if;

  perform pg_advisory_xact_lock(hashtextextended('driver-loads:' || new.driver_id, 0));
  select * into o from public.loads l
  where l.driver_id = new.driver_id and l.id <> new.id
    and l.status in ('booked', 'in_transit')
    and l.pickup_at < new.dropoff_at and l.dropoff_at > new.pickup_at
  order by l.pickup_at
  limit 1;
  if found then
    raise exception 'The times overlap with this driver''s load % (% - %)', o.load_id,
      to_char(o.pickup_at at time zone o.pickup_tz, 'MM/DD HH24:MI'),
      to_char(o.dropoff_at at time zone o.dropoff_tz, 'MM/DD HH24:MI')
      using errcode = '22023';
  end if;
  return null;
end $$;
revoke all on function public.loads_no_overlap() from public, anon, authenticated;

-- "a_": runs before the other after-triggers, which update the driver
create trigger a_loads_no_overlap after insert or update on public.loads
  for each row execute function public.loads_no_overlap();
