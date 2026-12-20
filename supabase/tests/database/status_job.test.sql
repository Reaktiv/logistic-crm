-- Scheduled status job tests (pgTAP). Run with: npm run test:db
begin;
create extension if not exists pgtap with schema extensions;
select plan(17);

-- isolate from seed data: the job must only see this test's loads
update public.loads set status = 'delivered' where status in ('booked', 'in_transit');

insert into public.dispatchers (id, name) values ('00000000-0000-0000-0000-0000000000d1', 'Job Dispatcher');
insert into public.companies (id, name) values ('00000000-0000-0000-0000-0000000000c1', 'Job Co');
insert into public.drivers (id, name, company_id, dispatcher_id) values
  ('00000000-0000-0000-0000-0000000000a1', 'Pickup passed', '00000000-0000-0000-0000-0000000000c1', '00000000-0000-0000-0000-0000000000d1'),
  ('00000000-0000-0000-0000-0000000000a2', 'Dropoff passed', '00000000-0000-0000-0000-0000000000c1', '00000000-0000-0000-0000-0000000000d1'),
  ('00000000-0000-0000-0000-0000000000a3', 'Dropoff passed, next booked', '00000000-0000-0000-0000-0000000000c1', '00000000-0000-0000-0000-0000000000d1'),
  ('00000000-0000-0000-0000-0000000000a4', 'Manual override', '00000000-0000-0000-0000-0000000000c1', '00000000-0000-0000-0000-0000000000d1'),
  ('00000000-0000-0000-0000-0000000000a5', 'Dropoff today', '00000000-0000-0000-0000-0000000000c1', '00000000-0000-0000-0000-0000000000d1'),
  ('00000000-0000-0000-0000-0000000000a6', 'Not started', '00000000-0000-0000-0000-0000000000c1', '00000000-0000-0000-0000-0000000000d1');

insert into public.loads (load_id, driver_id, pickup_at, pickup_tz, pickup_location, dropoff_at, dropoff_tz, dropoff_location, miles, rate, status) values
  -- a1: booked, pickup 1h ago, delivers in 3 days
  ('JOB-A1', '00000000-0000-0000-0000-0000000000a1', now() - interval '1 hour', 'America/Chicago', 'Kenosha, WI', now() + interval '3 days', 'America/New_York', 'Jefferson, GA', 800, 2000, 'booked'),
  -- a2: in transit, drop-off 1h ago, nothing next
  ('JOB-A2', '00000000-0000-0000-0000-0000000000a2', now() - interval '1 day', 'America/Chicago', 'Chicago, IL', now() - interval '1 hour', 'America/New_York', 'Cleveland, OH', 350, 1200, 'in_transit'),
  -- a3: in transit, drop-off 1h ago, next load booked for tomorrow
  ('JOB-A3', '00000000-0000-0000-0000-0000000000a3', now() - interval '1 day', 'America/Chicago', 'Chicago, IL', now() - interval '1 hour', 'America/New_York', 'Avenel, NJ', 800, 2400, 'in_transit'),
  ('JOB-A3-NEXT', '00000000-0000-0000-0000-0000000000a3', now() + interval '1 day', 'America/New_York', 'Avenel, NJ', now() + interval '2 days', 'America/New_York', 'Taunton, MA', 250, 900, 'booked'),
  -- a4: in transit, drop-off 1h ago, but a dispatcher marked the driver Home
  ('JOB-A4', '00000000-0000-0000-0000-0000000000a4', now() - interval '1 day', 'America/Chicago', 'Chicago, IL', now() - interval '1 hour', 'America/New_York', 'Windsor, CT', 900, 2700, 'in_transit'),
  -- a5: in transit, delivers in a moment (today)
  ('JOB-A5', '00000000-0000-0000-0000-0000000000a5', now() - interval '5 hours', 'America/New_York', 'Avenel, NJ', now() + interval '2 seconds', 'America/New_York', 'Cranbury, NJ', 40, 400, 'in_transit'),
  -- a6: booked for tomorrow: nothing should happen yet
  ('JOB-A6', '00000000-0000-0000-0000-0000000000a6', now() + interval '1 day', 'America/New_York', 'Avenel, NJ', now() + interval '2 days', 'America/New_York', 'Taunton, MA', 250, 900, 'booked');

update public.drivers set status = 'covered' where id = '00000000-0000-0000-0000-0000000000a1';
update public.drivers set status = 'on_the_way', prebook = true
  where id in ('00000000-0000-0000-0000-0000000000a2', '00000000-0000-0000-0000-0000000000a3', '00000000-0000-0000-0000-0000000000a5');
update public.drivers set status = 'home' where id = '00000000-0000-0000-0000-0000000000a4';

select is((select jobname from cron.job where jobname = 'dispatch-status-job'), 'dispatch-status-job', 'the job is scheduled in pg_cron');
select is((select schedule from cron.job where jobname = 'dispatch-status-job'), '*/5 * * * *', 'every 5 minutes');

select lives_ok($$ select public.run_status_job() $$, 'run_status_job() runs');

-- 1. pickup passed
select is((select status from public.loads where load_id = 'JOB-A1'), 'in_transit'::public.load_status, 'pickup passed: load -> in_transit');
select is((select status from public.drivers where id = '00000000-0000-0000-0000-0000000000a1'), 'on_the_way'::public.driver_status, 'pickup passed: driver covered -> on_the_way');

-- 2. drop-off passed, no next load
select is((select status from public.loads where load_id = 'JOB-A2'), 'delivered'::public.load_status, 'drop-off passed: load -> delivered');
select results_eq(
  $$ select status::text, current_location, prebook, pu_location from public.drivers where id = '00000000-0000-0000-0000-0000000000a2' $$,
  $$ values ('ready_today', 'Cleveland, OH', false, null::text) $$,
  'drop-off passed, no next load: ready_today at the drop-off location, prebook off');

-- 2b. drop-off passed, next load booked
select results_eq(
  $$ select status::text, current_location, prebook, pu_location from public.drivers where id = '00000000-0000-0000-0000-0000000000a3' $$,
  $$ values ('covered', 'Avenel, NJ', true, 'Avenel, NJ') $$,
  'drop-off passed with a next load: covered, pointing at the next pickup');
select is(
  (select ready_at from public.drivers where id = '00000000-0000-0000-0000-0000000000a3'),
  (select dropoff_at from public.loads where load_id = 'JOB-A3-NEXT'),
  'ready time moves to the next load''s drop-off');

-- manual override wins
select results_eq(
  $$ select status::text, current_location from public.drivers where id = '00000000-0000-0000-0000-0000000000a4' $$,
  $$ values ('home', 'Windsor, CT') $$,
  'a manually set status (Home) is kept; only the location follows the load');

-- 3. drop-off is today
select is((select status from public.drivers where id = '00000000-0000-0000-0000-0000000000a5'), 'ready_today'::public.driver_status, 'drop-off today, nothing booked: on_the_way -> ready_today');
select is((select status from public.loads where load_id = 'JOB-A5'), 'in_transit'::public.load_status, 'the load itself stays in transit until drop-off passes');

-- untouched
select is((select status from public.loads where load_id = 'JOB-A6'), 'booked'::public.load_status, 'future loads are not touched');
select is((select status from public.drivers where id = '00000000-0000-0000-0000-0000000000a6'), 'covered'::public.driver_status, 'their driver stays covered');

-- idempotent: a second run changes nothing, and a manual override made in between sticks
update public.drivers set status = 'not_ready' where id = '00000000-0000-0000-0000-0000000000a2';
select is(public.run_status_job(), '{"started": 0, "delivered": 0, "ready_today": 0}'::jsonb, 'second run is a no-op');
select is((select status from public.drivers where id = '00000000-0000-0000-0000-0000000000a2'), 'not_ready'::public.driver_status, 'manual override after the job is not undone');
select is((select count(*)::int from public.driver_status_log where driver_id = '00000000-0000-0000-0000-0000000000a2' and new ->> 'status' = 'ready_today'), 1, 'job changes are written to driver_status_log');

select * from finish();
rollback;
