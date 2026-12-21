-- Cancelled, rejected and removed loads never count: not in a driver's "Current",
-- not in dispatcher totals. One function holds the rule.
create function public.load_counts(p_status public.load_status) returns boolean
language sql immutable as $$
  select p_status not in ('cancelled', 'rejected', 'removed')
$$;
grant execute on function public.load_counts(public.load_status) to authenticated, service_role;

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
    and public.load_counts(l.status)
) g on true;

create or replace view public.v_dispatcher_week with (security_invoker = true) as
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
where public.load_counts(l.status)
group by l.dispatcher_id, dp.name, l.week_start;

-- Load statuses follow the clock (booked -> in transit at pickup, -> delivered at drop-off):
-- run the status job every minute instead of every 5, so the Loads page is never far behind.
select cron.unschedule(jobid) from cron.job where jobname = 'dispatch-status-job';
select cron.schedule('dispatch-status-job', '* * * * *', $$select public.run_status_job()$$);
