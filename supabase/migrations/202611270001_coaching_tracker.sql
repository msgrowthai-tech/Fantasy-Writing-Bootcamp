create table if not exists public.fwb_tracker (
  id boolean primary key default true check (id),
  revision bigint not null default 0 check (revision >= 0),
  state jsonb not null check (jsonb_typeof(state) = 'object')
);

alter table public.fwb_tracker enable row level security;
revoke all on public.fwb_tracker from anon, authenticated;
grant select, update on public.fwb_tracker to service_role;

insert into public.fwb_tracker (state)
select jsonb_build_object(
  'students', '[]'::jsonb,
  'submissions', '[]'::jsonb,
  'breaks', '[]'::jsonb,
  'coaches', jsonb_build_array('Jed', 'Peter', 'Beth', 'Steph', 'Tabby'),
  'houses', jsonb_build_array('Ashfall', 'Honeygrove', 'Mistveil', 'Silverleaf', 'Starforge', 'Sunspear', 'Winterglass'),
  'modules', jsonb_agg(jsonb_build_object('name', 'Module ' || n, 'instruction', '') order by n)
)
from generate_series(1, 12) as n
on conflict (id) do nothing;
