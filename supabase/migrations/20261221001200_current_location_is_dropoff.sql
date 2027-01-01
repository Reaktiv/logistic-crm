-- "Current Location" on the board is where the driver will be empty: the drop-off of the load they are
-- booked on. Dispatchers search the next load from there, so it must change as soon as a load is booked,
-- not only once the load is delivered.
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
      current_location = new.dropoff_location,
      ready_at = new.dropoff_at,
      ready_tz = new.dropoff_tz
  where d.id = new.driver_id;
  return null;
end $$;

-- Same job as before; the only change: when a load is delivered and another one is already booked,
-- the location moves on to that next load's drop-off (it used to show the delivered load's drop-off).
CREATE OR REPLACE FUNCTION public.run_status_job()
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  r public.loads;
  v_next public.loads;
  v_started integer := 0;
  v_delivered integer := 0;
  v_ready_today integer := 0;
begin
  -- 1. pickup passed
  for r in
    select * from public.loads
    where status = 'booked' and pickup_at <= now()
    order by pickup_at
    for update
  loop
    update public.loads set status = 'in_transit' where id = r.id;
    update public.drivers set status = 'on_the_way'
    where id = r.driver_id and status = 'covered';
    v_started := v_started + 1;
  end loop;

  -- 2. drop-off passed
  for r in
    select * from public.loads
    where status = 'in_transit' and dropoff_at <= now()
    order by dropoff_at
    for update
  loop
    update public.loads set status = 'delivered' where id = r.id;

    select * into v_next
    from public.loads n
    where n.driver_id = r.driver_id and n.id <> r.id and n.status in ('booked', 'in_transit')
    order by n.pickup_at
    limit 1;

    if found then
      update public.drivers d set
        current_location = v_next.dropoff_location,
        prebook = true,
        pu_location = v_next.pickup_location,
        ready_at = v_next.dropoff_at,
        ready_tz = v_next.dropoff_tz,
        status = case
          when d.status in ('on_the_way', 'ready_today', 'covered') then
            case when v_next.status = 'in_transit' then 'on_the_way' else 'covered' end
          else d.status
        end
      where d.id = r.driver_id;
    else
      update public.drivers d set
        current_location = r.dropoff_location,
        prebook = false,
        pu_location = null,
        status = case
          when d.status in ('on_the_way', 'covered', 'ready_today') then 'ready_today'
          else d.status
        end
      where d.id = r.driver_id;
    end if;
    v_delivered := v_delivered + 1;
  end loop;

  -- 3. drop-off is today and nothing else is booked
  update public.drivers d set status = 'ready_today'
  where d.status = 'on_the_way'
    and exists (
      select 1 from public.loads l
      where l.driver_id = d.id and l.status = 'in_transit'
        and (l.dropoff_at at time zone public.business_tz())::date <= public.business_today()
    )
    and not exists (
      select 1 from public.loads n
      where n.driver_id = d.id and n.status = 'booked'
    );
  get diagnostics v_ready_today = row_count;

  return jsonb_build_object('started', v_started, 'delivered', v_delivered, 'ready_today', v_ready_today);
end $function$;

-- Fix the drivers that already have a load ahead of them: point them at its drop-off.
-- With several loads ahead, the one that ends last is where the driver ends up.
update public.drivers d
set current_location = l.dropoff_location
from (
  select distinct on (driver_id) driver_id, dropoff_location
  from public.loads
  where status in ('booked', 'in_transit')
  order by driver_id, dropoff_at desc
) l
where l.driver_id = d.id
  and d.current_location is distinct from l.dropoff_location;
