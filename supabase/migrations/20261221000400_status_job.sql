-- Scheduled status automation (pg_cron, every 5 minutes).
--
-- The job reacts to two moments in a load's life, once each:
--
--   1. PICKUP PASSED      load: booked -> in_transit
--                         driver: covered -> on_the_way
--   2. DROP-OFF PASSED    load: in_transit -> delivered
--                         driver: current_location = drop-off location, then
--                           * no next load: status -> ready_today, prebook = false, PU location cleared
--                           * next load booked: status -> covered (or on_the_way if it already
--                             started), PU location / ready time point at the next load
--
-- plus one rule about "today":
--
--   3. DROP-OFF IS TODAY  (business timezone) and nothing else is booked:
--                         driver: on_the_way -> ready_today   ("Ready (today) trucks")
--
-- Manual overrides win: steps 1 and 2 fire once per load and only move a driver out of
-- the status the automation itself would have set (a driver marked Home / Not Ready by a
-- dispatcher keeps that status). Step 3 only ever touches drivers that are "on_the_way".
-- Cancelled / TONU loads are ignored. Cancelling a load does not roll the driver back —
-- fix the board by hand.

create extension if not exists pg_cron with schema pg_catalog;

create function public.run_status_job() returns jsonb
language plpgsql security definer set search_path = '' as $$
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
        current_location = r.dropoff_location,
        prebook = true,
        pu_location = v_next.pickup_location,
        ready_at = v_next.dropoff_at,
        ready_tz = v_next.dropoff_tz,
        status = case
          when d.status in ('on_the_way', 'ready_today', 'covered') then
            case when v_next.status = 'in_transit' then 'on_the_way' else 'covered' end::public.driver_status
          else d.status
        end
      where d.id = r.driver_id;
    else
      update public.drivers d set
        current_location = r.dropoff_location,
        prebook = false,
        pu_location = null,
        status = case
          when d.status in ('on_the_way', 'covered', 'ready_today') then 'ready_today'::public.driver_status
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
end $$;

revoke all on function public.run_status_job() from public, anon;
grant execute on function public.run_status_job() to authenticated, service_role;

-- (re)schedule: every 5 minutes
select cron.unschedule(jobid) from cron.job where jobname = 'dispatch-status-job';
select cron.schedule('dispatch-status-job', '*/5 * * * *', $$select public.run_status_job()$$);
