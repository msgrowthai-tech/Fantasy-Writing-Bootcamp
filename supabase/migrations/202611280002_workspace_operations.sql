create table if not exists public.fwb_reconciliation_reviews (
  issue_id text primary key check (length(issue_id) between 1 and 180),
  status text not null check (status in ('open','in_review','resolved')),
  notes text not null default '' check (length(notes) <= 2000),
  updated_at timestamptz not null,
  updated_by text not null
);
alter table public.fwb_reconciliation_reviews enable row level security;
revoke all on public.fwb_reconciliation_reviews from anon, authenticated;
grant select,insert,update on public.fwb_reconciliation_reviews to service_role;

create table if not exists public.fwb_directory_overrides (
  person_key text primary key check (length(person_key) between 1 and 180),
  active boolean,
  updated_at timestamptz not null
);
alter table public.fwb_directory_overrides enable row level security;
revoke all on public.fwb_directory_overrides from anon, authenticated;
grant select,insert,update on public.fwb_directory_overrides to service_role;
