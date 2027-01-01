-- The Telegram bot runs in Telegram's cloud and reads the upcoming loads itself, every minute.
-- It gets neither the service role key nor a login: only this function, opened by a random token
-- whose SHA-256 is kept here. To revoke access: delete from private.bot_tokens;
create schema if not exists private;
revoke all on schema private from public, anon, authenticated;

create table private.bot_tokens (
  token_sha256 text primary key check (token_sha256 ~ '^[0-9a-f]{64}$'),
  created_at timestamptz not null default now()
);
alter table private.bot_tokens enable row level security;

create function public.bot_upcoming_loads(p_token text)
returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
begin
  if not exists (
    select 1 from private.bot_tokens t
    where t.token_sha256 = encode(sha256(convert_to(p_token, 'UTF8')), 'hex')
  ) then
    raise exception 'invalid bot token' using errcode = '42501';
  end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'id', l.id, 'load_id', l.load_id,
      'pickup_at', floor(extract(epoch from l.pickup_at))::bigint,
      'driver', d.name, 'dispatcher', s.name,
      'pickup', l.pickup_location, 'dropoff', l.dropoff_location) order by l.pickup_at)
    from public.loads l
    left join public.drivers d on d.id = l.driver_id
    left join public.dispatchers s on s.id = l.dispatcher_id
    where l.status = 'booked' and l.pickup_at > now() and l.pickup_at < now() + interval '48 hours'
  ), '[]'::jsonb);
end $$;
revoke all on function public.bot_upcoming_loads(text) from public, authenticated;
grant usage on schema public to anon;
grant execute on function public.bot_upcoming_loads(text) to anon, service_role;
