-- Drivers: the date a driver joined. Settings -> Drivers lists newest drivers first by this date
-- (it replaces the hand-typed sort number there). Defaults to today in the business timezone.
alter table public.drivers add column joined_on date;
update public.drivers
set joined_on = (created_at at time zone public.business_tz())::date;
alter table public.drivers
  alter column joined_on set default public.business_today(),
  alter column joined_on set not null;

-- The board view lists its columns, so the new one is added at the end.
create or replace view public.v_driver_board with (security_invoker = true) as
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
  end as pct_of_target,
  d.joined_on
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
