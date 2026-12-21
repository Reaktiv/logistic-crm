-- A new upcoming load always makes its driver Covered (+ prebook, PU location, ready time),
-- also when the driver is still On the way with the previous load: "Covered" on the board
-- means "the next load is booked". (Before, a driver hauling another load stayed On the way.)
-- Back-filled loads (already delivered / cancelled, or drop-off in the past) still change nothing.
create or replace function public.loads_after_insert_driver() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.status not in ('booked', 'in_transit') or new.dropoff_at <= now() then
    return null;
  end if;

  update public.drivers d
  set status = 'covered',
      prebook = true,
      pu_location = new.pickup_location,
      ready_at = new.dropoff_at,
      ready_tz = new.dropoff_tz
  where d.id = new.driver_id;
  return null;
end $$;
