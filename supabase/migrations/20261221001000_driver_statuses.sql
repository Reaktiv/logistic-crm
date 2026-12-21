-- Driver statuses become data instead of a fixed list, so the office can add, rename,
-- recolour, reorder and delete them in Settings -> Statuses.
--
--   key        stable identifier stored in drivers.status (made from the first name, never changes)
--   name       what the board shows
--   color      background colour of the status pill (text colour is derived from it)
--   is_ready   counts in "Ready (today) trucks" and in the Ready queue
--   is_system  set by the automation (new load / status job) or the default for new drivers:
--              can be renamed and recoloured, never deleted
create table public.driver_statuses (
  id uuid primary key default gen_random_uuid(),
  key text not null default '' unique check (key ~ '^[a-z0-9_]+$'), -- '' = made by the trigger
  name text not null unique check (btrim(name) <> ''),
  color text not null default '#e5e5e5' check (color ~ '^#[0-9a-f]{6}$'),
  is_ready boolean not null default false,
  is_system boolean not null default false,
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create trigger driver_statuses_set_updated_at before update on public.driver_statuses
  for each row execute function public.set_updated_at();

-- key: made from the name on insert, frozen afterwards; system rows cannot be deleted
create function public.driver_statuses_before_write() returns trigger
language plpgsql as $$
declare
  v_base text;
  v_key text;
  v_n integer := 1;
begin
  if tg_op = 'DELETE' then
    if old.is_system then
      raise exception '"%" is set automatically by the system and cannot be deleted. You can rename or recolour it.', old.name
        using errcode = '23514';
    end if;
    return old;
  end if;
  if tg_op = 'UPDATE' then
    new.key := old.key;
    new.is_system := old.is_system;
    return new;
  end if;
  if new.key is null or new.key = '' then
    v_base := btrim(regexp_replace(lower(new.name), '[^a-z0-9]+', '_', 'g'), '_');
    if v_base = '' then v_base := 'status'; end if;
    v_key := v_base;
    while exists (select 1 from public.driver_statuses s where s.key = v_key) loop
      v_n := v_n + 1;
      v_key := v_base || '_' || v_n;
    end loop;
    new.key := v_key;
  end if;
  return new;
end $$;
create trigger driver_statuses_before_write before insert or update or delete on public.driver_statuses
  for each row execute function public.driver_statuses_before_write();

insert into public.driver_statuses (key, name, color, is_ready, is_system, sort_order) values
  ('ready',       'Ready',       '#ff0000', true,  false, 1),
  ('sleep',       'Sleep',       '#5a3286', false, false, 2),
  ('ready_today', 'Ready Today', '#473822', true,  true,  3),
  ('on_the_way',  'On the way',  '#0a53a8', false, true,  4),
  ('covered',     'Covered',     '#11734b', false, true,  5),
  ('not_ready',   'Not Ready',   '#ffe5a0', false, true,  6),
  ('home',        'Home',        '#bfe1f6', false, false, 7);

alter table public.driver_statuses enable row level security;
create policy "authenticated full access" on public.driver_statuses
  for all to authenticated using (true) with check (true);
grant select, insert, update, delete on public.driver_statuses to authenticated, service_role;
create trigger driver_statuses_broadcast after insert or update or delete on public.driver_statuses
  for each row execute function public.broadcast_row_change();

-- drivers.status: enum -> text that points at driver_statuses.key
drop view public.v_driver_board;
alter table public.drivers alter column status drop default;
alter table public.drivers alter column status type text using status::text;
alter table public.drivers alter column status set default 'not_ready';
alter table public.drivers
  add constraint drivers_status_fkey foreign key (status) references public.driver_statuses (key)
  on update cascade on delete restrict;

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

-- The automation, unchanged except that statuses are plain text now.
CREATE OR REPLACE FUNCTION public.drivers_log_status()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_old jsonb;
  v_new jsonb;
begin
  select coalesce(jsonb_object_agg(n.key, o.value), '{}'::jsonb),
         coalesce(jsonb_object_agg(n.key, n.value), '{}'::jsonb)
    into v_old, v_new
  from jsonb_each(to_jsonb(new)) n
  join jsonb_each(to_jsonb(old)) o on o.key = n.key
  where n.key = any (public.driver_status_fields())
    and n.value is distinct from o.value;

  if v_new <> '{}'::jsonb then
    insert into public.driver_status_log (driver_id, old, new) values (new.id, v_old, v_new);
  end if;
  return null;
end $function$

;

CREATE OR REPLACE FUNCTION public.loads_after_insert_driver()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  if new.status not in ('booked', 'in_transit') or new.dropoff_at <= now() then
    return null;
  end if;

  update public.drivers d
  set status = case
        when d.status = 'on_the_way' and exists (
          select 1 from public.loads l
          where l.driver_id = d.id and l.id <> new.id and l.status = 'in_transit'
        ) then d.status
        else 'covered'
      end,
      prebook = true,
      pu_location = new.pickup_location,
      ready_at = new.dropoff_at,
      ready_tz = new.dropoff_tz
  where d.id = new.driver_id;
  return null;
end $function$

;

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
        current_location = r.dropoff_location,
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
end $function$

;

drop type public.driver_status;
