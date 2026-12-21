-- A colour per company, used only to tell companies apart at a glance in lists
-- (Settings, Loads, search). The Update Board does not use it.
alter table public.companies
  add column color text check (color is null or color ~ '^#[0-9a-f]{6}$');

-- Existing companies get distinct starting colours in their current order.
with palette as (
  select array['#2563eb', '#16a34a', '#dc2626', '#d97706', '#7c3aed',
               '#0891b2', '#db2777', '#65a30d', '#ea580c', '#475569'] as colors
), ranked as (
  select id, row_number() over (order by sort_order, name) as rn from public.companies
)
update public.companies c
set color = p.colors[((r.rn - 1) % array_length(p.colors, 1)) + 1]
from ranked r, palette p
where c.id = r.id;
