-- The bot's token opens the upcoming loads and nothing else.
begin;
select plan(6);
insert into private.bot_tokens (token_sha256) values (encode(sha256('test-token'), 'hex'));
insert into public.companies (id, name) values ('00000000-0000-0000-0000-0000000000b1', 'BOT TEST CO');
insert into public.dispatchers (id, name) values ('00000000-0000-0000-0000-0000000000b2', 'Bot Test Disp');
insert into public.drivers (id, name, company_id) values ('00000000-0000-0000-0000-0000000000b3', 'Bot Test Driver', '00000000-0000-0000-0000-0000000000b1');
insert into public.loads (load_id, driver_id, company_id, dispatcher_id, pickup_at, pickup_tz, pickup_location, dropoff_at, dropoff_tz, dropoff_location, miles, rate)
select 'BOT-' || h, '00000000-0000-0000-0000-0000000000b3', '00000000-0000-0000-0000-0000000000b1', '00000000-0000-0000-0000-0000000000b2',
  now() + make_interval(hours => h), 'America/Chicago', 'A', now() + make_interval(hours => h + 9), 'America/Chicago', 'B', 100, 500
from unnest(array[2, 60]) h;
set local role anon;
select ok(public.bot_upcoming_loads('test-token') @> '[{"load_id":"BOT-2","driver":"Bot Test Driver","dispatcher":"Bot Test Disp","pickup":"A","dropoff":"B"}]', 'the token returns upcoming loads');
select ok(not public.bot_upcoming_loads('test-token') @> '[{"load_id":"BOT-60"}]', 'loads later than 48 hours are left out');
select throws_ok($$ select public.bot_upcoming_loads('wrong') $$, '42501', 'invalid bot token', 'a wrong token is refused');
select throws_ok($$ select public.bot_upcoming_loads(null) $$, '42501', 'invalid bot token', 'no token is refused');
select throws_ok($$ select * from public.loads $$, '42501', null, 'anon still cannot read loads');
select throws_ok($$ select * from private.bot_tokens $$, '42501', null, 'anon cannot read the tokens');
select * from finish();
rollback;
