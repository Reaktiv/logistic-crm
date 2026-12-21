-- Seed data for local development (`supabase db reset` runs this after migrations).
-- The shared login account is created separately: `npm run create-user`.
-- Loads are dated relative to "now" so the current and previous week always have data,
-- plus three fixed examples from the original sheet (week Nov 29 – Dec 5, 2026).

insert into public.dispatchers (name, commission_pct, sort_order) values
  ('Zayn', 1.5, 1),
  ('Otabek', 1.5, 2),
  ('Abror', 1.5, 3),
  ('Morris', 2.0, 4);

insert into public.companies (name, sort_order) values
  ('XON', 1),
  ('SDH', 2),
  ('SIJ', 3),
  ('A&A', 4),
  ('Fast and Fair', 5);

insert into public.drivers
  (company_id, dispatcher_id, name, is_team, phone, weekly_target, sort_order,
   status, current_location, ready_at, ready_tz, home_by, home_location, notes)
select c.id, dp.id, v.name, v.is_team, v.phone, v.target, v.sort_order,
       v.status::public.driver_status, v.current_location,
       case when v.ready_in_h is null then null else date_trunc('minute', now()) + make_interval(hours => v.ready_in_h) end,
       v.ready_tz,
       case when v.home_in_d is null then null else public.business_today() + v.home_in_d end,
       v.home_location, v.notes
from (values
  -- company, dispatcher, driver, team, phone, target, sort, status, current location, ready in (h), ready tz, home in (days), home location, notes
  ('XON', 'Zayn',   'Orom Azodov',              false, '+1 312 555 0101',  4290.00, 1, 'not_ready',   'Bedford Park, IL', null, 'America/Chicago',     null, null, null),
  ('XON', 'Zayn',   'Khamroqul',                false, '+1 312 555 0102',  4290.00, 2, 'not_ready',   'Austell, GA',      null, 'America/New_York',    null, null, null),
  ('XON', 'Zayn',   'KUDRAT (team 2)',          true,  '+1 312 555 0103',  8580.00, 3, 'not_ready',   'Austell, GA',      null, 'America/New_York',    null, null, 'Shop ga kiradi. Tom abetdan keyin ready bulad'),
  ('XON', 'Otabek', 'Muhammadsodik Sidiqov',    false, '+1 312 555 0104',  4290.00, 4, 'ready_today', 'Los Angeles, CA',  5,    'America/Los_Angeles', null, null, null),
  ('XON', 'Otabek', 'Umid',                     false, '+1 312 555 0105',  4290.00, 5, 'home',        'Hanahan, SC',      null, 'America/New_York',    null, null, null),

  ('SDH', 'Otabek', 'Boburjon',                 false, '+1 773 555 0111',  4290.00, 1, 'not_ready',   'Bedford Park, IL', null, 'America/Chicago',     null, null, null),
  ('SDH', 'Otabek', 'ADYL',                     false, '+1 773 555 0112',  4290.00, 2, 'not_ready',   'Smithfield, NC',   null, 'America/New_York',    null, null, null),
  ('SDH', 'Abror',  'Abdulljon',                true,  '+1 773 555 0113', 10010.00, 3, 'not_ready',   'Fall River, MA',   null, 'America/New_York',    null, null, null),
  ('SDH', 'Abror',  'Sherzod',                  false, '+1 773 555 0114',  4290.00, 4, 'ready_today', 'Columbus, OH',     3,    'America/New_York',    null, null, null),
  ('SDH', 'Abror',  'Jasur',                    false, '+1 773 555 0115',  4290.00, 5, 'not_ready',   'Dallas, TX',       null, 'America/Chicago',     null, null, 'Truck in the shop'),

  ('SIJ', 'Abror',  'Bayram Team',              true,  '+1 708 555 0121', 10010.00, 1, 'not_ready',   'Plymouth, MI',     null, 'America/New_York',    2,    'Cranbury, NJ', 'Need to be home'),
  ('SIJ', 'Morris', 'OSMAN KAYA ( Team 2 )',    true,  '+1 708 555 0122',  8580.00, 2, 'not_ready',   'Romeoville, IL',   30,   'America/Chicago',     6,    'Romeoville, IL', 'Sunday need to be IL home'),
  ('SIJ', 'Morris', 'Serdar team',              true,  '+1 708 555 0123', 10010.00, 3, 'home',        'Manchester, CT',   null, 'America/New_York',    null, null, null),
  ('SIJ', 'Morris', 'Dovran and Habib ( Team 2 )', true, '+1 708 555 0124', 8580.00, 4, 'not_ready',  'Chicago, IL',      null, 'America/Chicago',     6,    'Harrisburg, PA', 'Sunday need to be PA home'),
  ('SIJ', 'Morris', 'Fatih',                    false, '+1 708 555 0125', 10010.00, 5, 'home',        'Windsor, CT',      null, 'America/New_York',    null, null, null),

  ('A&A', 'Zayn',   'Oyjamol',                  false, '+1 253 555 0131',  4290.00, 1, 'not_ready',   'Rialto, CA',       null, 'America/Los_Angeles', null, null, null),
  ('A&A', 'Zayn',   'Jurabek Usmonov',          false, '+1 253 555 0132',  4290.00, 2, 'not_ready',   'Cleveland, OH',    null, 'America/New_York',    null, null, null),
  ('A&A', 'Otabek', 'ADAKHAMJON',               false, '+1 253 555 0133',  4290.00, 3, 'ready_today', 'Jessup, PA',       8,    'America/New_York',    null, null, null),
  ('A&A', 'Otabek', 'Mukhammadali Umarjonov',   false, '+1 253 555 0134',  4290.00, 4, 'ready_today', 'Spartanburg, SC',  12,   'America/New_York',    null, null, null),
  ('A&A', 'Abror',  'NODIRJON MUKHAMADIEV',     false, '+1 253 555 0135',  4290.00, 5, 'ready_today', 'Detroit, MI',      26,   'America/New_York',    null, null, null),

  ('Fast and Fair', 'Morris', 'Farxod',                     false, '+1 860 555 0141',  4290.00, 1, 'not_ready',   'Cromwell, CT',      null, 'America/New_York', null, null, null),
  ('Fast and Fair', 'Morris', 'ABDULATIFKHON ZOKIRKHONOV',  false, '+1 860 555 0142', 10010.00, 2, 'ready_today', 'Cranbury, NJ',      2,    'America/New_York', null, null, null),
  ('Fast and Fair', 'Zayn',   'NODIRKHON',                  false, '+1 860 555 0143', 10010.00, 3, 'ready_today', 'West Deptford, NJ', 18,   'America/New_York', null, null, null),
  ('Fast and Fair', 'Zayn',   'Sobirjon ( Team 2 )',        true,  '+1 860 555 0144', 10010.00, 4, 'home',        'Wilmington, DE',    null, 'America/New_York', 1,    'Wilmington, DE', null),
  ('Fast and Fair', 'Abror',  'Trev',                       false, '+1 860 555 0145', 10010.00, 5, 'not_ready',   'West Columbia, SC', null, 'America/New_York', null, null, null)
) as v (company, dispatcher, name, is_team, phone, target, sort_order, status, current_location,
        ready_in_h, ready_tz, home_in_d, home_location, notes)
join public.companies c on c.name = v.company
join public.dispatchers dp on dp.name = v.dispatcher;

-- ---------------------------------------------------------------------------
-- Loads. Inserted oldest first so the "load saved" trigger leaves each driver
-- pointing at their latest active load.
-- ---------------------------------------------------------------------------
with rel (load_id, driver, week_off, dow, at_time, pu_tz, pu_loc, hours, do_tz, do_loc, miles, rate, forced_status) as (
  values
  -- previous week
  ('114KX2P9D',   'Orom Azodov',                -1, 0, '06:00', 'America/Chicago',     'Kenosha, WI',        30, 'America/New_York',    'Jefferson, GA',     795,  2450.00, null),
  ('112M4QRT8',   'Khamroqul',                  -1, 1, '09:30', 'America/New_York',    'Jefferson, GA',      20, 'America/New_York',    'Chesapeake, VA',    560,  1599.00, null),
  ('T-113PLD7W2', 'KUDRAT (team 2)',            -1, 0, '14:00', 'America/Los_Angeles', 'Kent, WA',           52, 'America/New_York',    'Fall River, MA',    3050, 8420.50, null),
  ('116ZN3V5C',   'KUDRAT (team 2)',            -1, 3, '08:00', 'America/New_York',    'Fall River, MA',     40, 'America/Chicago',     'Romeoville, IL',    1010, 3120.00, null),
  ('111HB8S4K',   'Boburjon',                   -1, 1, '07:15', 'America/Chicago',     'Kenosha, WI',        22, 'America/Chicago',     'Mt. Juliet, TN',    520,  1654.92, null),
  ('117QW2E6R',   'Boburjon',                   -1, 3, '10:00', 'America/Chicago',     'Mt. Juliet, TN',     26, 'America/New_York',    'Smithfield, NC',    610,  1900.00, null),
  ('113RT9Y1U',   'ADYL',                       -1, 0, '18:00', 'America/New_York',    'Chesapeake, VA',     18, 'America/New_York',    'New Castle, DE',    250,  980.45,  null),
  ('115AS7D3F',   'ADYL',                       -1, 2, '06:30', 'America/New_York',    'New Castle, DE',     24, 'America/New_York',    'Plymouth, MI',      640,  2476.00, null),
  ('T-112GH5J8K', 'Abdulljon',                  -1, 1, '05:00', 'America/New_York',    'New Castle, DE',     34, 'America/Chicago',     'Chicago, IL',       760,  3301.65, null),
  ('118LZ4X6C',   'Bayram Team',                -1, 0, '11:00', 'America/New_York',    'Cranbury, NJ',       48, 'America/Los_Angeles', 'Rialto, CA',        2760, 9706.61, null),
  ('119VB2N7M',   'Bayram Team',                -1, 3, '09:00', 'America/Los_Angeles', 'Rialto, CA',         50, 'America/New_York',    'Plymouth, MI',      2230, 6800.00, null),
  ('111QA5Z8X',   'OSMAN KAYA ( Team 2 )',      -1, 1, '13:00', 'America/Chicago',     'Romeoville, IL',     44, 'America/New_York',    'Manchester, CT',    900,  4137.84, null),
  ('114WS3E9D',   'Dovran and Habib ( Team 2 )', -1, 0, '08:30', 'America/Chicago',    'Chicago, IL',        60, 'America/Los_Angeles', 'Los Angeles, CA',   2015, 7504.46, null),
  ('116RF6T2G',   'Fatih',                      -1, 2, '07:00', 'America/New_York',    'Windsor, CT',        30, 'America/New_York',    'Spartanburg, SC',   830,  3341.01, null),
  ('112YH8U4J',   'Oyjamol',                    -1, 1, '06:45', 'America/Los_Angeles', 'Kent, WA',           28, 'America/Los_Angeles', 'Rialto, CA',        1160, 3980.00, null),
  ('117IK1O5L',   'Jurabek Usmonov',            -1, 2, '15:00', 'America/New_York',    'Avenel, NJ',         16, 'America/New_York',    'Cleveland, OH',     460,  1725.50, null),
  ('113PM7N2B',   'ADAKHAMJON',                 -1, 4, '04:00', 'America/New_York',    'Bellingham, MA',     14, 'America/New_York',    'Jessup, PA',        290,  1210.00, 'cancelled'),
  ('115CV9X3Z',   'Farxod',                     -1, 3, '12:00', 'America/New_York',    'North Andover, MA',  10, 'America/New_York',    'Cromwell, CT',      130,  250.00,  'tonu'),
  -- current week
  ('114TB6G1H',   'Orom Azodov',                 0, 0, '05:06', 'America/Chicago',     'Bedford Park, IL',   28, 'America/New_York',    'Austell, GA',       715,  1417.37, null),
  ('116JN8M3K',   'Khamroqul',                   0, 0, '16:01', 'America/New_York',    'Jefferson, GA',      30, 'America/Chicago',     'Kenosha, WI',       800,  1599.00, null),
  ('T-118DS4A7Q', 'KUDRAT (team 2)',             0, 1, '15:30', 'America/New_York',    'Austell, GA',        46, 'America/Los_Angeles', 'Los Angeles, CA',   2180, 7210.00, null),
  ('111FG2H6J',   'Boburjon',                    0, 0, '09:00', 'America/Chicago',     'Bedford Park, IL',   34, 'America/Denver',      'Denver, CO',        1000, 4954.92, null),
  ('119KL5Z8X',   'ADYL',                        0, 1, '21:09', 'America/New_York',    'Chesapeake, VA',     20, 'America/New_York',    'Fall River, MA',    600,  2456.45, null),
  ('112CV7B4N',   'Abdulljon',                   0, 2, '05:12', 'America/New_York',    'New Castle, DE',     30, 'America/New_York',    'Fall River, MA',    330,  1301.65, null),
  ('115MQ9W2E',   'Bayram Team',                 0, 0, '03:45', 'America/New_York',    'Cranbury, NJ',       68, 'America/Los_Angeles', 'Kent, WA',          2850, 10706.61, null),
  ('117RT3Y6U',   'Dovran and Habib ( Team 2 )', 0, 1, '10:00', 'America/Chicago',     'Chicago, IL',        40, 'America/New_York',    'Taunton, MA',       1000, 4504.46, null),
  ('113IO8P1A',   'Oyjamol',                     0, 2, '11:14', 'America/Los_Angeles', 'Kent, WA',           24, 'America/Los_Angeles', 'Rialto, CA',        1160, 4100.00, null),
  ('116SD4F7G',   'Jurabek Usmonov',             0, 1, '10:35', 'America/New_York',    'Avenel, NJ',         14, 'America/New_York',    'Cleveland, OH',     460,  1850.00, null),
  ('118HJ2K5L',   'Farxod',                      0, 0, '17:19', 'America/New_York',    'North Andover, MA',  9,  'America/New_York',    'Cromwell, CT',      130,  720.52,  null)
),
fixed (load_id, driver, pickup_local, pu_tz, pu_loc, hours, do_tz, do_loc, miles, rate) as (
  values
  -- examples from the original loads sheet
  ('115TB8G9H',   'Mukhammadali Umarjonov',      timestamp '2026-12-01 08:00', 'America/Chicago',  'Baton Rouge, LA', 26, 'America/New_York', 'Parrows Point, MD', 1194, 9000.00),
  ('T-111CNMFP7', 'Dovran and Habib ( Team 2 )', timestamp '2026-12-01 10:00', 'America/New_York', 'Middletown, DE',  40, 'America/New_York', 'Teterboro, NJ',     1835, 6604.72),
  ('1147D1NT7',   'NODIRJON MUKHAMADIEV',        timestamp '2026-11-30 07:00', 'America/Chicago',  'Matteson, IL',    10, 'America/Chicago',  'Mt. Juliet, TN',    459,  1810.06)
),
all_loads as (
  select load_id, driver,
         ((public.current_week_start() + week_off * 7 + dow)::timestamp + at_time::time) at time zone pu_tz as pickup_at,
         pu_tz, pu_loc, hours, do_tz, do_loc, miles, rate, forced_status
  from rel
  union all
  select load_id, driver, pickup_local at time zone pu_tz, pu_tz, pu_loc, hours, do_tz, do_loc, miles, rate, null
  from fixed
)
insert into public.loads
  (load_id, driver_id, pickup_at, pickup_tz, pickup_location,
   dropoff_at, dropoff_tz, dropoff_location, miles, rate, status)
select a.load_id, d.id, a.pickup_at, a.pu_tz, a.pu_loc,
       a.pickup_at + make_interval(hours => a.hours), a.do_tz, a.do_loc, a.miles, a.rate,
       coalesce(a.forced_status,
         case when a.pickup_at + make_interval(hours => a.hours) <= now() then 'delivered'
              when a.pickup_at <= now() then 'in_transit'
              else 'booked' end)::public.load_status
from all_loads a
join public.drivers d on d.name = a.driver
order by a.pickup_at;

-- Drivers currently rolling on an in-transit load are "On the way".
update public.drivers d
set status = 'on_the_way',
    current_location = l.pickup_location,
    pu_location = l.pickup_location,
    ready_at = l.dropoff_at,
    ready_tz = l.dropoff_tz
from public.loads l
where l.driver_id = d.id and l.status = 'in_transit'
  and not exists (
    select 1 from public.loads n
    where n.driver_id = d.id and n.status = 'booked'
  );

-- Everyone who finished a load and has nothing booked sits where they last delivered.
update public.drivers d
set current_location = last.dropoff_location
from (
  select distinct on (driver_id) driver_id, dropoff_location
  from public.loads
  where status = 'delivered'
  order by driver_id, dropoff_at desc
) last
where last.driver_id = d.id
  and d.status in ('not_ready', 'ready_today')
  and d.name not in ('Jasur', 'Trev');

-- Make a few rows look stale (> 12h) so the dimming is visible on the board.
alter table public.drivers disable trigger drivers_before_update;
update public.drivers set status_updated_at = now() - interval '19 hours'
where name in ('Umid', 'Serdar team', 'Trev');
alter table public.drivers enable trigger drivers_before_update;

-- Company colours (lists only; the Update Board does not use them).
with palette as (
  select array['#2563eb', '#16a34a', '#dc2626', '#d97706', '#7c3aed',
               '#0891b2', '#db2777', '#65a30d', '#ea580c', '#475569'] as colors
), ranked as (
  select id, row_number() over (order by sort_order, name) as rn from public.companies
)
update public.companies c
set color = p.colors[((r.rn - 1) % array_length(p.colors, 1)) + 1]
from ranked r, palette p
where c.id = r.id and c.color is null;
