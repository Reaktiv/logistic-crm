-- Views and RPCs shared by the web app and the future Telegram bot.

-- ---------------------------------------------------------------------------
-- v_driver_board: driver + names + this week's gross vs target
-- ---------------------------------------------------------------------------
create view public.v_driver_board with (security_invoker = true) as
select
  d.id,
  d.name,
  d.company_id,
  d.dispatcher_id,
  d.is_team,
  d.phone,
  d.weekly_target,
  d.is_active,
  d.sort_order,
  d.status,
  d.prebook,
  d.current_location,
  d.pu_location,
  d.ready_at,
  d.ready_tz,
  d.home_by,
  d.home_location,
  d.notes,
  d.status_updated_at,
  d.created_at,
  d.updated_at,
  c.name as company_name,
  c.sort_order as company_sort_order,
  dp.name as dispatcher_name,
  coalesce(g.gross, 0)::numeric(12, 2) as current_week_gross, -- "Current"
  d.weekly_target as required, -- "Required"
  case when d.weekly_target > 0
       then round(coalesce(g.gross, 0) / d.weekly_target * 100, 1)
  end as pct_of_target
from public.drivers d
join public.companies c on c.id = d.company_id
join public.dispatchers dp on dp.id = d.dispatcher_id
left join lateral (
  select sum(l.rate) as gross
  from public.loads l
  where l.driver_id = d.id
    and l.week_start = public.current_week_start()
    and l.status <> 'cancelled'
) g on true;

-- ---------------------------------------------------------------------------
-- v_weekly_loads: loads + names (+ wall-clock pickup / drop-off in their own tz)
-- ---------------------------------------------------------------------------
create view public.v_weekly_loads with (security_invoker = true) as
select
  l.id,
  l.load_id,
  l.load_id_norm,
  l.driver_id,
  l.company_id,
  l.dispatcher_id,
  l.pickup_at,
  l.pickup_tz,
  l.pickup_location,
  l.dropoff_at,
  l.dropoff_tz,
  l.dropoff_location,
  l.miles,
  l.rate,
  l.commission_pct,
  l.commission,
  l.rpm,
  l.week_start,
  l.status,
  l.created_at,
  l.updated_at,
  (l.pickup_at at time zone l.pickup_tz) as pickup_local,
  (l.dropoff_at at time zone l.dropoff_tz) as dropoff_local,
  d.name as driver_name,
  d.is_team as driver_is_team,
  c.name as company_name,
  dp.name as dispatcher_name
from public.loads l
join public.drivers d on d.id = l.driver_id
join public.companies c on c.id = l.company_id
join public.dispatchers dp on dp.id = l.dispatcher_id;

-- ---------------------------------------------------------------------------
-- v_dispatcher_week: per dispatcher per week (cancelled loads excluded)
-- ---------------------------------------------------------------------------
create view public.v_dispatcher_week with (security_invoker = true) as
select
  l.dispatcher_id,
  dp.name as dispatcher_name,
  l.week_start,
  count(*)::int as load_count,
  sum(l.miles)::numeric(12, 2) as total_miles,
  sum(l.rate)::numeric(14, 2) as gross,
  sum(l.commission)::numeric(14, 2) as commission,
  round(sum(l.rate) / nullif(sum(l.miles), 0), 2) as avg_rpm
from public.loads l
join public.dispatchers dp on dp.id = l.dispatcher_id
where l.status <> 'cancelled'
group by l.dispatcher_id, dp.name, l.week_start;

-- ---------------------------------------------------------------------------
-- RPCs
-- ---------------------------------------------------------------------------

-- Live duplicate check for the Add load form / bot.
create function public.load_id_exists(p_load_id text, p_exclude_id uuid default null)
returns boolean
language sql stable as $$
  select exists (
    select 1 from public.loads l
    where l.load_id_norm = public.normalize_load_id(p_load_id)
      and (p_exclude_id is null or l.id <> p_exclude_id)
  )
$$;

create function public.validate_load_input(
  p_load_id text,
  p_driver_id uuid,
  p_pickup_local timestamp,
  p_pickup_tz text,
  p_pickup_location text,
  p_dropoff_local timestamp,
  p_dropoff_tz text,
  p_dropoff_location text,
  p_miles numeric,
  p_rate numeric,
  p_exclude_id uuid default null
) returns void
language plpgsql stable as $$
begin
  if public.normalize_load_id(p_load_id) = '' then
    raise exception 'Load ID is required' using errcode = '22023';
  end if;
  if public.load_id_exists(p_load_id, p_exclude_id) then
    raise exception 'This load already exists' using errcode = '23505',
      detail = format('Load ID %s is already booked.', public.normalize_load_id(p_load_id));
  end if;
  if p_driver_id is null or not exists (select 1 from public.drivers where id = p_driver_id) then
    raise exception 'Driver is required' using errcode = '22023';
  end if;
  if p_pickup_local is null or p_dropoff_local is null then
    raise exception 'Pickup and drop-off date & time are required' using errcode = '22023';
  end if;
  if p_pickup_tz is null or p_dropoff_tz is null
     or not public.is_valid_tz(p_pickup_tz) or not public.is_valid_tz(p_dropoff_tz) then
    raise exception 'Unknown timezone' using errcode = '22023';
  end if;
  if (p_dropoff_local at time zone p_dropoff_tz) <= (p_pickup_local at time zone p_pickup_tz) then
    raise exception 'Drop-off must be after pickup' using errcode = '22023';
  end if;
  if btrim(coalesce(p_pickup_location, '')) = '' or btrim(coalesce(p_dropoff_location, '')) = '' then
    raise exception 'Pickup and drop-off locations are required' using errcode = '22023';
  end if;
  if p_miles is null or p_miles <= 0 then
    raise exception 'Miles must be greater than 0' using errcode = '22023';
  end if;
  if p_rate is null or p_rate <= 0 then
    raise exception 'Rate must be greater than 0' using errcode = '22023';
  end if;
end $$;

-- add_load: the ONE way to book a load (web + bot).
-- Pickup / drop-off are passed as wall-clock time + IANA timezone, exactly as the
-- dispatcher reads them on Relay ("Dec 20 05:06 CST" -> '2026-12-20 05:06', 'America/Chicago').
-- p_dispatcher_id defaults to the driver's assigned dispatcher.
create function public.add_load(
  p_load_id text,
  p_driver_id uuid,
  p_pickup_local timestamp,
  p_pickup_tz text,
  p_pickup_location text,
  p_dropoff_local timestamp,
  p_dropoff_tz text,
  p_dropoff_location text,
  p_miles numeric,
  p_rate numeric,
  p_dispatcher_id uuid default null,
  p_status public.load_status default 'booked'
) returns public.loads
language plpgsql as $$
declare
  v_load public.loads;
begin
  perform public.validate_load_input(p_load_id, p_driver_id, p_pickup_local, p_pickup_tz,
    p_pickup_location, p_dropoff_local, p_dropoff_tz, p_dropoff_location, p_miles, p_rate);

  if p_dispatcher_id is not null
     and not exists (select 1 from public.dispatchers where id = p_dispatcher_id) then
    raise exception 'Dispatcher not found' using errcode = '22023';
  end if;

  insert into public.loads (
    load_id, driver_id, dispatcher_id,
    pickup_at, pickup_tz, pickup_location,
    dropoff_at, dropoff_tz, dropoff_location,
    miles, rate, status
  ) values (
    p_load_id, p_driver_id, p_dispatcher_id,
    p_pickup_local at time zone p_pickup_tz, p_pickup_tz, btrim(p_pickup_location),
    p_dropoff_local at time zone p_dropoff_tz, p_dropoff_tz, btrim(p_dropoff_location),
    p_miles, p_rate, coalesce(p_status, 'booked')
  )
  returning * into v_load;

  return v_load;
end $$;

-- update_load: same validation as add_load, for the edit dialog.
create function public.update_load(
  p_id uuid,
  p_load_id text,
  p_driver_id uuid,
  p_pickup_local timestamp,
  p_pickup_tz text,
  p_pickup_location text,
  p_dropoff_local timestamp,
  p_dropoff_tz text,
  p_dropoff_location text,
  p_miles numeric,
  p_rate numeric,
  p_dispatcher_id uuid,
  p_status public.load_status
) returns public.loads
language plpgsql as $$
declare
  v_load public.loads;
begin
  perform public.validate_load_input(p_load_id, p_driver_id, p_pickup_local, p_pickup_tz,
    p_pickup_location, p_dropoff_local, p_dropoff_tz, p_dropoff_location, p_miles, p_rate, p_id);

  update public.loads set
    load_id = p_load_id,
    driver_id = p_driver_id,
    dispatcher_id = coalesce(p_dispatcher_id, dispatcher_id),
    pickup_at = p_pickup_local at time zone p_pickup_tz,
    pickup_tz = p_pickup_tz,
    pickup_location = btrim(p_pickup_location),
    dropoff_at = p_dropoff_local at time zone p_dropoff_tz,
    dropoff_tz = p_dropoff_tz,
    dropoff_location = btrim(p_dropoff_location),
    miles = p_miles,
    rate = p_rate,
    status = coalesce(p_status, status)
  where id = p_id
  returning * into v_load;

  if not found then
    raise exception 'Load not found' using errcode = 'P0002';
  end if;
  return v_load;
end $$;

-- set_driver_ready: set "Ready time" from wall-clock time + timezone
-- (null local time = unknown / "let us know").
create function public.set_driver_ready(
  p_driver_id uuid,
  p_ready_local timestamp,
  p_ready_tz text
) returns public.drivers
language plpgsql as $$
declare
  v_driver public.drivers;
begin
  if p_ready_local is not null and (p_ready_tz is null or not public.is_valid_tz(p_ready_tz)) then
    raise exception 'Unknown timezone' using errcode = '22023';
  end if;

  update public.drivers set
    ready_at = case when p_ready_local is null then null else p_ready_local at time zone p_ready_tz end,
    ready_tz = coalesce(p_ready_tz, ready_tz)
  where id = p_driver_id
  returning * into v_driver;

  if not found then
    raise exception 'Driver not found' using errcode = 'P0002';
  end if;
  return v_driver;
end $$;
