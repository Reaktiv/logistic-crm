-- Drivers are no longer assigned to a dispatcher; the dispatcher is chosen on every load.
-- Assignments made earlier are kept, but nothing requires or edits them any more, and they
-- must not stop a dispatcher from being deleted.
alter table public.drivers alter column dispatcher_id drop not null;
alter table public.drivers drop constraint drivers_dispatcher_id_fkey;
alter table public.drivers
  add constraint drivers_dispatcher_id_fkey foreign key (dispatcher_id) references public.dispatchers (id)
  on delete set null;

-- left join: a driver without a dispatcher must still be on the board
create or replace view public.v_driver_board with (security_invoker = true) as
 SELECT d.id,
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
    c.name AS company_name,
    c.sort_order AS company_sort_order,
    dp.name AS dispatcher_name,
    COALESCE(g.gross, 0::numeric)::numeric(12,2) AS current_week_gross,
    d.weekly_target AS required,
        CASE
            WHEN d.weekly_target > 0::numeric THEN round(COALESCE(g.gross, 0::numeric) / d.weekly_target * 100::numeric, 1)
            ELSE NULL::numeric
        END AS pct_of_target,
    d.joined_on
   FROM public.drivers d
     JOIN public.companies c ON c.id = d.company_id
     LEFT JOIN public.dispatchers dp ON dp.id = d.dispatcher_id
     LEFT JOIN LATERAL ( SELECT sum(l.rate) AS gross
           FROM public.loads l
          WHERE l.driver_id = d.id AND l.week_start = public.current_week_start() AND public.load_counts(l.status)) g ON true;
