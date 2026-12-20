-- Dispatch CRM — core schema.
-- All business rules (week calculation, commission snapshot, duplicate check,
-- driver status automation, audit logs) live here so the web app and the future
-- Telegram bot get identical behaviour from the same tables / RPCs.

create extension if not exists pgcrypto with schema extensions;

-- ---------------------------------------------------------------------------
-- Enums
-- ---------------------------------------------------------------------------
create type public.driver_status as enum ('ready_today', 'on_the_way', 'covered', 'home', 'not_ready');
create type public.load_status as enum ('booked', 'in_transit', 'delivered', 'cancelled', 'tonu');

-- ---------------------------------------------------------------------------
-- Generic helpers
-- ---------------------------------------------------------------------------
create function public.set_updated_at() returns trigger
language plpgsql as $$
begin
  new.updated_at := now();
  return new;
end $$;

create function public.is_valid_tz(p_tz text) returns boolean
language sql stable as $$
  select p_tz is null or exists (select 1 from pg_catalog.pg_timezone_names where name = p_tz)
$$;

-- ---------------------------------------------------------------------------
-- settings (single row) — THE place for business timezone + week rule inputs
-- ---------------------------------------------------------------------------
create table public.settings (
  id smallint primary key default 1 check (id = 1),
  business_tz text not null default 'America/New_York' check (public.is_valid_tz(business_tz)),
  default_commission_pct numeric(6, 3) not null default 1.5
    check (default_commission_pct >= 0 and default_commission_pct <= 100),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
insert into public.settings default values;

create trigger settings_set_updated_at before update on public.settings
  for each row execute function public.set_updated_at();

-- Business timezone (configurable in settings).
create function public.business_tz() returns text
language sql stable as $$
  select business_tz from public.settings where id = 1
$$;

create function public.default_commission_pct() returns numeric
language sql stable as $$
  select default_commission_pct from public.settings where id = 1
$$;

-- WEEK RULE (single definition): a week runs Sunday 00:00 -> Saturday 23:59 in
-- the business timezone. Returns the Sunday (date) of the week containing p_ts.
create function public.week_start_for(p_ts timestamptz) returns date
language sql stable as $$
  select d - extract(dow from d)::int
  from (select (p_ts at time zone public.business_tz())::date as d) s
$$;

create function public.current_week_start() returns date
language sql stable as $$
  select public.week_start_for(now())
$$;

-- "Today" in the business timezone.
create function public.business_today() returns date
language sql stable as $$
  select (now() at time zone public.business_tz())::date
$$;

-- ---------------------------------------------------------------------------
-- dispatchers (a plain list of names, NOT login accounts)
-- ---------------------------------------------------------------------------
create table public.dispatchers (
  id uuid primary key default gen_random_uuid(),
  name text not null unique check (btrim(name) <> ''),
  commission_pct numeric(6, 3) not null default 1.5
    check (commission_pct >= 0 and commission_pct <= 100),
  -- Telegram user id; the future bot maps a Telegram user to a dispatcher with it.
  telegram_id bigint unique,
  -- Reserved for per-user accounts later (nullable, unused in phase 1).
  user_id uuid unique references auth.users (id) on delete set null,
  is_active boolean not null default true,
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create trigger dispatchers_set_updated_at before update on public.dispatchers
  for each row execute function public.set_updated_at();

-- New dispatchers get the default commission from settings unless one is given.
create function public.dispatchers_default_pct() returns trigger
language plpgsql as $$
begin
  if new.commission_pct is null then
    new.commission_pct := public.default_commission_pct();
  end if;
  return new;
end $$;
create trigger dispatchers_default_pct before insert on public.dispatchers
  for each row execute function public.dispatchers_default_pct();

-- ---------------------------------------------------------------------------
-- companies (carrier MC accounts)
-- ---------------------------------------------------------------------------
create table public.companies (
  id uuid primary key default gen_random_uuid(),
  name text not null unique check (btrim(name) <> ''),
  is_active boolean not null default true,
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create trigger companies_set_updated_at before update on public.companies
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- drivers (+ live status fields shown on the Update Board)
-- ---------------------------------------------------------------------------
create table public.drivers (
  id uuid primary key default gen_random_uuid(),
  name text not null check (btrim(name) <> ''),
  company_id uuid not null references public.companies (id) on delete restrict,
  -- every driver has exactly one assigned dispatcher
  dispatcher_id uuid not null references public.dispatchers (id) on delete restrict,
  is_team boolean not null default false,
  phone text,
  weekly_target numeric(12, 2) not null default 0 check (weekly_target >= 0), -- "Required"
  is_active boolean not null default true,
  sort_order integer not null default 0,
  -- live status fields
  status public.driver_status not null default 'not_ready',
  prebook boolean not null default false,
  current_location text,
  pu_location text, -- next pickup
  ready_at timestamptz, -- null = unknown / "let us know"
  ready_tz text check (public.is_valid_tz(ready_tz)),
  home_by date,
  home_location text,
  notes text,
  status_updated_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (company_id, name)
);
create index drivers_company_idx on public.drivers (company_id, sort_order);
create index drivers_dispatcher_idx on public.drivers (dispatcher_id);

-- ---------------------------------------------------------------------------
-- driver_status_log (audit of every status-field change)
-- ---------------------------------------------------------------------------
create table public.driver_status_log (
  id uuid primary key default gen_random_uuid(),
  driver_id uuid not null references public.drivers (id) on delete cascade,
  changed_at timestamptz not null default now(),
  changed_by uuid default auth.uid(), -- shared account today; real users later
  old jsonb not null,
  new jsonb not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index driver_status_log_driver_idx on public.driver_status_log (driver_id, changed_at desc);

create function public.driver_status_fields() returns text[]
language sql immutable as $$
  select array['status', 'prebook', 'current_location', 'pu_location', 'ready_at',
               'ready_tz', 'home_by', 'home_location', 'notes']
$$;

create function public.drivers_before_update() returns trigger
language plpgsql as $$
begin
  new.updated_at := now();
  if (new.status, new.prebook, new.current_location, new.pu_location, new.ready_at,
      new.ready_tz, new.home_by, new.home_location, new.notes)
     is distinct from
     (old.status, old.prebook, old.current_location, old.pu_location, old.ready_at,
      old.ready_tz, old.home_by, old.home_location, old.notes) then
    new.status_updated_at := now();
  end if;
  return new;
end $$;
create trigger drivers_before_update before update on public.drivers
  for each row execute function public.drivers_before_update();

create function public.drivers_log_status() returns trigger
language plpgsql security definer set search_path = '' as $$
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
end $$;
create trigger drivers_log_status after update on public.drivers
  for each row execute function public.drivers_log_status();

-- ---------------------------------------------------------------------------
-- loads
-- ---------------------------------------------------------------------------
create table public.loads (
  id uuid primary key default gen_random_uuid(),
  load_id text not null, -- Relay ID as typed
  load_id_norm text not null unique, -- uppercase, whitespace removed: duplicate check
  driver_id uuid not null references public.drivers (id) on delete restrict,
  company_id uuid not null references public.companies (id) on delete restrict, -- from driver
  dispatcher_id uuid not null references public.dispatchers (id) on delete restrict,
  pickup_at timestamptz not null,
  pickup_tz text not null check (public.is_valid_tz(pickup_tz)),
  pickup_location text not null,
  dropoff_at timestamptz not null,
  dropoff_tz text not null check (public.is_valid_tz(dropoff_tz)),
  dropoff_location text not null,
  miles numeric(10, 2) not null check (miles > 0),
  rate numeric(12, 2) not null check (rate > 0), -- USD
  commission_pct numeric(6, 3) not null, -- snapshot of the dispatcher's % at insert
  commission numeric(12, 2) generated always as (round(rate * commission_pct / 100, 2)) stored,
  rpm numeric(10, 2) generated always as (round(rate / miles, 2)) stored,
  week_start date not null, -- Sunday of the pickup week (business timezone), set by trigger
  status public.load_status not null default 'booked',
  created_by uuid default auth.uid(), -- reserved for per-user accounts later
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint loads_dropoff_after_pickup check (dropoff_at > pickup_at)
);
create index loads_week_idx on public.loads (week_start desc, pickup_at);
create index loads_driver_week_idx on public.loads (driver_id, week_start);
create index loads_dispatcher_week_idx on public.loads (dispatcher_id, week_start);

create function public.normalize_load_id(p_load_id text) returns text
language sql immutable as $$
  select upper(regexp_replace(coalesce(p_load_id, ''), '\s', '', 'g'))
$$;

-- Fills every derived column. Runs for direct inserts/updates AND the RPCs.
create function public.loads_before_write() returns trigger
language plpgsql as $$
declare
  v_company uuid;
  v_dispatcher uuid;
begin
  new.updated_at := now();
  new.load_id := btrim(coalesce(new.load_id, ''));
  new.load_id_norm := public.normalize_load_id(new.load_id);
  if new.load_id_norm = '' then
    raise exception 'Load ID is required' using errcode = '23514';
  end if;

  if exists (select 1 from public.loads l where l.load_id_norm = new.load_id_norm and l.id <> new.id) then
    raise exception 'This load already exists' using errcode = '23505',
      detail = format('Load ID %s is already booked.', new.load_id_norm);
  end if;

  if tg_op = 'INSERT' or new.driver_id is distinct from old.driver_id then
    select d.company_id, d.dispatcher_id into v_company, v_dispatcher
    from public.drivers d where d.id = new.driver_id;
    if not found then
      raise exception 'Driver not found' using errcode = '23503';
    end if;
    new.company_id := v_company; -- company always follows the driver
    if new.dispatcher_id is null then
      new.dispatcher_id := v_dispatcher;
    end if;
  end if;

  -- Commission snapshot: taken once at insert. Editing the dispatcher's % later
  -- never rewrites past loads. Re-snapshot only if the load moves to another dispatcher.
  if tg_op = 'INSERT' then
    if new.commission_pct is null then
      select coalesce(dp.commission_pct, public.default_commission_pct()) into new.commission_pct
      from public.dispatchers dp where dp.id = new.dispatcher_id;
    end if;
  elsif new.dispatcher_id is distinct from old.dispatcher_id
        and new.commission_pct is not distinct from old.commission_pct then
    select coalesce(dp.commission_pct, public.default_commission_pct()) into new.commission_pct
    from public.dispatchers dp where dp.id = new.dispatcher_id;
  end if;

  -- A load belongs to the week of its pickup date in the business timezone.
  new.week_start := public.week_start_for(new.pickup_at);
  return new;
end $$;
create trigger loads_before_write before insert or update on public.loads
  for each row execute function public.loads_before_write();

-- When the business timezone changes, re-assign every load to its week.
create function public.settings_after_update() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.business_tz is distinct from old.business_tz then
    update public.loads set week_start = public.week_start_for(pickup_at)
    where week_start is distinct from public.week_start_for(pickup_at);
  end if;
  return null;
end $$;
create trigger settings_after_update after update on public.settings
  for each row execute function public.settings_after_update();

-- ---------------------------------------------------------------------------
-- Driver automation: what happens when a load is saved
-- ---------------------------------------------------------------------------
-- On insert of an active load (booked / in transit, drop-off still ahead):
--   status = covered, prebook = true, pu_location = pickup, ready_at/ready_tz = drop-off.
-- Exceptions kept deliberately small:
--   * back-filled loads (already delivered / cancelled / TONU, or drop-off in the
--     past) do not touch the board;
--   * a driver who is currently on an in-transit load keeps "on_the_way" — the new
--     load is a prebook for after the current one.
create function public.loads_after_insert_driver() returns trigger
language plpgsql security definer set search_path = '' as $$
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
        else 'covered'::public.driver_status
      end,
      prebook = true,
      pu_location = new.pickup_location,
      ready_at = new.dropoff_at,
      ready_tz = new.dropoff_tz
  where d.id = new.driver_id;
  return null;
end $$;
create trigger loads_after_insert_driver after insert on public.loads
  for each row execute function public.loads_after_insert_driver();

-- ---------------------------------------------------------------------------
-- load_log (audit of load inserts / edits / deletes)
-- ---------------------------------------------------------------------------
create table public.load_log (
  id uuid primary key default gen_random_uuid(),
  load_id uuid not null, -- loads.id (no FK so the trail survives a delete)
  action text not null check (action in ('insert', 'update', 'delete')),
  changed_at timestamptz not null default now(),
  changed_by uuid default auth.uid(),
  old jsonb,
  new jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index load_log_load_idx on public.load_log (load_id, changed_at desc);

create function public.loads_log() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_old jsonb;
  v_new jsonb;
begin
  if tg_op = 'INSERT' then
    insert into public.load_log (load_id, action, old, new) values (new.id, 'insert', null, to_jsonb(new));
  elsif tg_op = 'DELETE' then
    insert into public.load_log (load_id, action, old, new) values (old.id, 'delete', to_jsonb(old), null);
  else
    select coalesce(jsonb_object_agg(n.key, o.value), '{}'::jsonb),
           coalesce(jsonb_object_agg(n.key, n.value), '{}'::jsonb)
      into v_old, v_new
    from jsonb_each(to_jsonb(new)) n
    join jsonb_each(to_jsonb(old)) o on o.key = n.key
    where n.key <> 'updated_at' and n.value is distinct from o.value;
    if v_new <> '{}'::jsonb then
      insert into public.load_log (load_id, action, old, new) values (new.id, 'update', v_old, v_new);
    end if;
  end if;
  return null;
end $$;
create trigger loads_log after insert or update or delete on public.loads
  for each row execute function public.loads_log();
