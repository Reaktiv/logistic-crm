-- "Prebook" means the driver already has a load after the one they are on: at least TWO unfinished loads
-- (being hauled now + the next one, or a far pickup + a short load that fills the gap before it).
-- It used to be switched on by every new load, so a driver with a single load showed "Yes".
-- Now it is recounted whenever the driver's set of unfinished loads changes: load added, deleted,
-- delivered, cancelled, reopened, moved to another driver. In between, a manual choice on the board stays.
create function public.refresh_prebook(p_driver_id uuid) returns void
language sql security definer set search_path = '' as $$
  update public.drivers d
  set prebook = c.two_or_more
  from (
    select count(*) >= 2 as two_or_more
    from public.loads l
    where l.driver_id = p_driver_id and l.status in ('booked', 'in_transit') and l.dropoff_at > now()
  ) c
  where d.id = p_driver_id and d.prebook is distinct from c.two_or_more;
$$;
revoke all on function public.refresh_prebook(uuid) from public, anon, authenticated;

create function public.loads_refresh_prebook() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_was boolean := false;
  v_is boolean := false;
begin
  if tg_op <> 'INSERT' then
    v_was := old.status in ('booked', 'in_transit') and old.dropoff_at > now();
  end if;
  if tg_op <> 'DELETE' then
    v_is := new.status in ('booked', 'in_transit') and new.dropoff_at > now();
  end if;

  if tg_op = 'UPDATE' then
    if new.driver_id is distinct from old.driver_id then
      perform public.refresh_prebook(old.driver_id);
      perform public.refresh_prebook(new.driver_id);
    elsif v_was <> v_is or (new.status is distinct from old.status and new.status not in ('booked', 'in_transit')) then
      -- the second case: the job marks a load delivered just after its drop-off time passed
      perform public.refresh_prebook(new.driver_id);
    end if;
  elsif tg_op = 'INSERT' and v_is then
    perform public.refresh_prebook(new.driver_id);
  elsif tg_op = 'DELETE' then
    perform public.refresh_prebook(old.driver_id);
  end if;
  return null;
end $$;
revoke all on function public.loads_refresh_prebook() from public, anon, authenticated;

create trigger loads_refresh_prebook after insert or delete or update on public.loads
  for each row execute function public.loads_refresh_prebook();

-- The two functions that used to set prebook themselves: unchanged except that they no longer touch it.
create or replace function public.loads_after_insert_driver() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.status not in ('booked', 'in_transit') or new.dropoff_at <= now() then
    return null;
  end if;

  update public.drivers d
  set status = 'covered',
      pu_location = new.pickup_location,
      current_location = new.dropoff_location,
      ready_at = new.dropoff_at,
      ready_tz = new.dropoff_tz
  where d.id = new.driver_id;
  return null;
end $$;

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

-- Correct what is on the board now, without making every row look freshly "Updated".
alter table public.drivers disable trigger drivers_before_update;
select public.refresh_prebook(id) from public.drivers;
alter table public.drivers enable trigger drivers_before_update;
