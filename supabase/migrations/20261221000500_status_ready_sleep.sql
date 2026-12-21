-- Two more manual driver statuses for the Update Board:
--   ready : the truck is ready right now (shown first, bright red)
--   sleep : the driver is resting
-- Both are set by dispatchers only; the load trigger and the status job treat them like any
-- other manual status (a new load still makes the driver covered).
alter type public.driver_status add value if not exists 'ready' before 'ready_today';
alter type public.driver_status add value if not exists 'sleep' before 'ready_today';
