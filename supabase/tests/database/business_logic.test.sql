-- DB business-logic tests (pgTAP). Run with: npm run test:db
begin;
create extension if not exists pgtap with schema extensions;
select plan(58);

-- Fixtures ------------------------------------------------------------------
update public.settings set business_tz = 'America/New_York', default_commission_pct = 1.5;

insert into public.dispatchers (id, name, commission_pct) values
  ('00000000-0000-0000-0000-0000000000d1', 'Test Dispatcher A', 1.5),
  ('00000000-0000-0000-0000-0000000000d2', 'Test Dispatcher B', 2.5);
insert into public.companies (id, name) values
  ('00000000-0000-0000-0000-0000000000c1', 'Test Co');
insert into public.drivers (id, name, company_id, dispatcher_id, weekly_target, status) values
  ('00000000-0000-0000-0000-0000000000a1', 'Test Driver 1', '00000000-0000-0000-0000-0000000000c1', '00000000-0000-0000-0000-0000000000d1', 4000, 'ready_today'),
  ('00000000-0000-0000-0000-0000000000a2', 'Test Driver 2', '00000000-0000-0000-0000-0000000000c1', '00000000-0000-0000-0000-0000000000d1', 4000, 'home');

-- 1. Week assignment: Sunday start, business timezone ---------------------------
select is(public.week_start_for('2026-12-16 12:00-05'), date '2026-12-13', 'Wednesday belongs to the week that started on Sunday');
select is(extract(dow from public.week_start_for('2026-12-16 12:00-05'))::int, 0, 'week_start is a Sunday');
select is(public.week_start_for('2026-12-19 23:59:59-05'), date '2026-12-13', 'Saturday 23:59:59 ET is still the old week');
select is(public.week_start_for('2026-12-20 00:00:00-05'), date '2026-12-20', 'Sunday 00:00 ET starts the new week');

-- pickup typed in Central time: Sat 23:30 CST is already Sun 00:30 in New York
select is(
  (public.add_load('WEEK-EDGE-1', '00000000-0000-0000-0000-0000000000a2',
     '2026-12-19 23:30', 'America/Chicago', 'Dallas, TX',
     '2026-12-20 10:00', 'America/Chicago', 'Austin, TX', 200, 800)).week_start,
  date '2026-12-20', 'load week uses the pickup time converted to the business timezone');
select is(
  (public.add_load('WEEK-EDGE-2', '00000000-0000-0000-0000-0000000000a2',
     '2026-12-19 22:30', 'America/Chicago', 'Dallas, TX',
     '2026-12-19 23:30', 'America/Chicago', 'Austin, TX', 200, 800)).week_start,
  date '2026-12-13', 'one hour earlier is Saturday 23:30 ET: previous week');

-- changing the business timezone re-assigns existing loads
update public.settings set business_tz = 'America/Los_Angeles';
select is((select week_start from public.loads where load_id = 'WEEK-EDGE-1'), date '2026-12-13',
  'changing settings.business_tz recomputes week_start');
update public.settings set business_tz = 'America/New_York';
select is((select week_start from public.loads where load_id = 'WEEK-EDGE-1'), date '2026-12-20',
  'and back again');

-- 2. Commission snapshot --------------------------------------------------------
select is(
  (public.add_load('COMM-1', '00000000-0000-0000-0000-0000000000a2',
     '2026-12-01 08:00', 'America/New_York', 'Baton Rouge, LA',
     '2026-12-02 10:00', 'America/New_York', 'Sparrows Point, MD', 1194, 9000)).commission_pct,
  1.5::numeric, 'commission % is copied from the dispatcher at insert');
select is((select commission from public.loads where load_id = 'COMM-1'), 135.00::numeric, 'commission = rate x pct / 100');
select is((select rpm from public.loads where load_id = 'COMM-1'), 7.54::numeric, 'rpm = rate / miles');
select is((select company_id from public.loads where load_id = 'COMM-1'),
  '00000000-0000-0000-0000-0000000000c1'::uuid, 'company is auto-filled from the driver');
select is((select dispatcher_id from public.loads where load_id = 'COMM-1'),
  '00000000-0000-0000-0000-0000000000d1'::uuid, 'dispatcher defaults to the driver''s assigned dispatcher');

update public.dispatchers set commission_pct = 3 where id = '00000000-0000-0000-0000-0000000000d1';
select is((select commission_pct from public.loads where load_id = 'COMM-1'), 1.5::numeric,
  'changing the dispatcher % later does not rewrite past loads');
select is(
  (public.add_load('COMM-2', '00000000-0000-0000-0000-0000000000a2',
     '2026-12-03 08:00', 'America/New_York', 'A, NY', '2026-12-03 18:00', 'America/New_York', 'B, NJ', 100, 1000)).commission,
  30.00::numeric, 'new loads use the new %');
select is(
  (public.add_load('COMM-3', '00000000-0000-0000-0000-0000000000a2',
     '2026-12-04 08:00', 'America/New_York', 'A, NY', '2026-12-04 18:00', 'America/New_York', 'B, NJ', 100, 1000,
     '00000000-0000-0000-0000-0000000000d2')).commission_pct,
  2.5::numeric, 'an explicitly chosen dispatcher supplies the snapshot');

-- 3. Duplicate load ID -----------------------------------------------------------
select throws_ok(
  $$ select public.add_load('  comm-1 ', '00000000-0000-0000-0000-0000000000a2',
       '2026-12-05 08:00', 'America/New_York', 'A, NY', '2026-12-05 18:00', 'America/New_York', 'B, NJ', 100, 1000) $$,
  '23505', 'This load already exists', 'add_load rejects a case / whitespace variant of an existing ID');
select throws_ok(
  $$ insert into public.loads (load_id, driver_id, pickup_at, pickup_tz, pickup_location, dropoff_at, dropoff_tz, dropoff_location, miles, rate)
     values ('Comm-1', '00000000-0000-0000-0000-0000000000a2', now(), 'America/New_York', 'A', now() + interval '1 day', 'America/New_York', 'B', 10, 10) $$,
  '23505', 'This load already exists', 'a direct insert is rejected the same way');
select ok(public.load_id_exists('comm-1 '), 'load_id_exists finds variants');
select ok(not public.load_id_exists('COMM-999'), 'load_id_exists is false for a new ID');
select throws_ok(
  $$ select public.add_load('BAD-1', '00000000-0000-0000-0000-0000000000a2',
       '2026-12-05 08:00', 'America/New_York', 'A, NY', '2026-12-05 07:00', 'America/New_York', 'B, NJ', 100, 1000) $$,
  '22023', 'Drop-off must be after pickup', 'drop-off before pickup is rejected');
select throws_ok(
  $$ select public.add_load('BAD-2', '00000000-0000-0000-0000-0000000000a2',
       '2026-12-05 08:00', 'America/New_York', 'A, NY', '2026-12-05 09:00', 'America/New_York', 'B, NJ', 0, 1000) $$,
  '22023', 'Miles must be greater than 0', 'zero miles is rejected');

-- 4. Driver-status trigger ---------------------------------------------------------
-- a back-filled (already delivered) load must not touch the board
select is((select status from public.drivers where id = '00000000-0000-0000-0000-0000000000a2'),
  'home', 'loads with a past drop-off do not change the driver');

select lives_ok(
  $$ select public.add_load('LIVE-1', '00000000-0000-0000-0000-0000000000a1',
       (now() at time zone 'America/Chicago')::timestamp + interval '2 hours', 'America/Chicago', 'Kenosha, WI',
       (now() at time zone 'America/Denver')::timestamp + interval '20 hours', 'America/Denver', 'Denver, CO', 1000, 3000) $$,
  'booking a future load works');
select results_eq(
  $$ select status::text, prebook, pu_location, current_location, ready_tz from public.drivers where id = '00000000-0000-0000-0000-0000000000a1' $$,
  $$ values ('covered', false, 'Kenosha, WI', 'Denver, CO', 'America/Denver') $$,
  'new load: driver becomes covered, a single load is not a prebook; PU location, current location (= drop-off) and ready timezone are set');
select is(
  (select ready_at from public.drivers where id = '00000000-0000-0000-0000-0000000000a1'),
  (select dropoff_at from public.loads where load_id = 'LIVE-1'),
  'ready time = drop-off time of the load');
select is(
  (select new ->> 'status' from public.driver_status_log
   where driver_id = '00000000-0000-0000-0000-0000000000a1' order by changed_at desc limit 1),
  'covered', 'the status change is written to driver_status_log');
select is(
  (select count(*)::int from public.load_log l join public.loads x on x.id = l.load_id where x.load_id = 'LIVE-1' and l.action = 'insert'),
  1, 'the insert is written to load_log');

-- 5. Cancelled loads are excluded from totals ----------------------------------------
select is(
  (select current_week_gross from public.v_driver_board where id = '00000000-0000-0000-0000-0000000000a1'),
  3000.00::numeric, 'board "Current" = this week''s gross');
update public.loads set status = 'cancelled' where load_id = 'LIVE-1';
select is(
  (select current_week_gross from public.v_driver_board where id = '00000000-0000-0000-0000-0000000000a1'),
  0.00::numeric, 'a cancelled load no longer counts on the board');
select is(
  (select sum(w.gross) from public.v_dispatcher_week w
   where w.dispatcher_id = '00000000-0000-0000-0000-0000000000d1'),
  11600.00::numeric, -- WEEK-EDGE-1 + WEEK-EDGE-2 + COMM-1 + COMM-2, without the cancelled LIVE-1
  'and is excluded from dispatcher gross / commission');

-- Rejected and removed loads follow the same rule
update public.loads set status = 'rejected' where load_id = 'COMM-1';
update public.loads set status = 'removed' where load_id = 'COMM-2';
select is(
  (select count(*)::int from public.loads
   where load_id in ('COMM-1', 'COMM-2') and public.load_counts(status)),
  0, 'rejected and removed loads do not count');
select is(
  (select sum(w.gross) from public.v_dispatcher_week w
   where w.dispatcher_id = '00000000-0000-0000-0000-0000000000d1'),
  (11600.00 - (select sum(rate) from public.loads where load_id in ('COMM-1', 'COMM-2')))::numeric,
  'and leave the dispatcher totals');

-- A driver still hauling one load gets the next one booked: Covered, not On the way
update public.drivers set status = 'on_the_way' where id = '00000000-0000-0000-0000-0000000000a2';
insert into public.loads (load_id, driver_id, pickup_at, pickup_tz, pickup_location, dropoff_at, dropoff_tz, dropoff_location, miles, rate, status)
values ('HAUL-1', '00000000-0000-0000-0000-0000000000a2', now() - interval '2 hours', 'America/New_York', 'A, TX',
        now() + interval '4 hours', 'America/New_York', 'B, TX', 100, 500, 'in_transit');
update public.drivers set status = 'on_the_way' where id = '00000000-0000-0000-0000-0000000000a2';
insert into public.loads (load_id, driver_id, pickup_at, pickup_tz, pickup_location, dropoff_at, dropoff_tz, dropoff_location, miles, rate)
values ('NEXT-1', '00000000-0000-0000-0000-0000000000a2', now() + interval '8 hours', 'America/New_York', 'B, TX',
        now() + interval '20 hours', 'America/New_York', 'C, TX', 300, 900);
select is((select status from public.drivers where id = '00000000-0000-0000-0000-0000000000a2'), 'covered',
  'booking the next load covers a driver who is still on the way');

-- Prebook = at least two unfinished loads
create function pg_temp.pb(p text) returns boolean language sql as
  $$ select prebook from public.drivers where id = ('00000000-0000-0000-0000-0000000000' || p)::uuid $$;
select is(pg_temp.pb('a2'), true, 'hauling one load with the next one booked: prebook on');
update public.loads set status = 'in_transit' where load_id = 'NEXT-1';
select is(pg_temp.pb('a2'), true, 'starting the next load keeps it on');
update public.loads set status = 'delivered' where load_id = 'HAUL-1';
select is(pg_temp.pb('a2'), false, 'one of the two delivered: prebook off');
update public.drivers set prebook = true where id = '00000000-0000-0000-0000-0000000000a2';
update public.loads set rate = 950, pickup_location = 'Z, TX' where load_id = 'NEXT-1';
select is(pg_temp.pb('a2'), true, 'a manual choice survives an unrelated edit of the load');
-- a far pickup booked first, then a short load before it
insert into public.loads (load_id, driver_id, pickup_at, pickup_tz, pickup_location, dropoff_at, dropoff_tz, dropoff_location, miles, rate)
values ('FAR-1', '00000000-0000-0000-0000-0000000000a1', now() + interval '20 hours', 'America/New_York', 'A, TX', now() + interval '40 hours', 'America/New_York', 'B, TX', 900, 2500);
select is(pg_temp.pb('a1'), false, 'one far load: prebook off');
insert into public.loads (load_id, driver_id, pickup_at, pickup_tz, pickup_location, dropoff_at, dropoff_tz, dropoff_location, miles, rate)
values ('SHORT-1', '00000000-0000-0000-0000-0000000000a1', now() + interval '2 hours', 'America/New_York', 'A, TX', now() + interval '7 hours', 'America/New_York', 'B, TX', 200, 600);
select is(pg_temp.pb('a1'), true, 'a short load before it: prebook on');
update public.loads set status = 'cancelled' where load_id = 'SHORT-1';
select is(pg_temp.pb('a1'), false, 'the short load cancelled: prebook off');
update public.loads set status = 'booked' where load_id = 'SHORT-1';
update public.loads set driver_id = '00000000-0000-0000-0000-0000000000a2' where load_id = 'SHORT-1';
select results_eq($$ select pg_temp.pb('a1'), pg_temp.pb('a2') $$, $$ values (false, true) $$,
  'moving a load to another driver recounts both');
delete from public.loads where load_id = 'SHORT-1';
select is(pg_temp.pb('a2'), false, 'deleting a load recounts');
insert into public.loads (load_id, driver_id, pickup_at, pickup_tz, pickup_location, dropoff_at, dropoff_tz, dropoff_location, miles, rate, status)
values ('OLD-1', '00000000-0000-0000-0000-0000000000a2', now() - interval '30 hours', 'America/New_York', 'A, TX', now() - interval '9 hours', 'America/New_York', 'B, TX', 200, 600, 'delivered');
select is(pg_temp.pb('a2'), false, 'a finished load does not count');

-- A driver's unfinished loads cannot overlap. a1 has FAR-1 from +20h to +40h.
create function pg_temp.book(p_id text, p_from int, p_to int, p_status text default 'booked') returns void language sql as $$
  insert into public.loads (load_id, driver_id, pickup_at, pickup_tz, pickup_location, dropoff_at, dropoff_tz, dropoff_location, miles, rate, status)
  values (p_id, '00000000-0000-0000-0000-0000000000a1', now() + make_interval(hours => p_from), 'America/Chicago', 'A, TX',
          now() + make_interval(hours => p_to), 'America/New_York', 'B, TX', 100, 500, p_status::public.load_status) $$;
select throws_like($$ select pg_temp.book('OV-1', 10, 21) $$, '%overlap%FAR-1%', 'drop-off after the next pickup is refused');
select throws_like($$ select pg_temp.book('OV-2', 39, 50) $$, '%overlap%FAR-1%', 'pickup before the previous drop-off is refused');
select throws_like($$ select pg_temp.book('OV-3', 10, 50) $$, '%overlap%FAR-1%', 'a load around another one is refused');
select lives_ok($$ select pg_temp.book('OV-4', 10, 20) $$, 'ending exactly at the next pickup is fine');
select throws_like($$ update public.loads set dropoff_at = now() + interval '25 hours' where load_id = 'OV-4' $$, '%overlap%FAR-1%',
  'moving a drop-off past the next pickup is refused');
select lives_ok($$ select pg_temp.book('OV-5', 22, 30, 'cancelled') $$, 'a cancelled load may overlap');
select throws_like($$ update public.loads set status = 'booked' where load_id = 'OV-5' $$, '%overlap%FAR-1%', 'but it cannot be reopened');
select lives_ok($$ update public.loads set rate = 1 where load_id = 'OV-5' $$, 'other edits are not affected');

-- 6. Editable driver statuses (Settings -> Statuses) ---------------------------------
insert into public.driver_statuses (name, color) values ('In the Shop!', '#ea580c');
select is((select key from public.driver_statuses where name = 'In the Shop!'), 'in_the_shop',
  'a new status gets its key from its name');
update public.driver_statuses set name = 'Shop', key = 'hacked' where name = 'In the Shop!';
select is((select key from public.driver_statuses where name = 'Shop'), 'in_the_shop',
  'renaming never changes the key drivers point at');
select throws_ok($$ delete from public.driver_statuses where key = 'covered' $$, '23514', null,
  'statuses the automation sets cannot be deleted');
update public.drivers set status = 'in_the_shop' where id = '00000000-0000-0000-0000-0000000000a1';
select throws_ok($$ delete from public.driver_statuses where key = 'in_the_shop' $$, '23503', null,
  'a status still used by a driver cannot be deleted');

-- Drivers without a dispatcher --------------------------------------------------------
select lives_ok(
  $$ insert into public.drivers (id, name, company_id)
     select '00000000-0000-0000-0000-0000000000af', 'No dispatcher', company_id
     from public.drivers where id = '00000000-0000-0000-0000-0000000000a1' $$,
  'a driver can be added without a dispatcher');
select is((select count(*)::int from public.v_driver_board where id = '00000000-0000-0000-0000-0000000000af'),
  1, 'and is on the board');

select * from finish();
rollback;
