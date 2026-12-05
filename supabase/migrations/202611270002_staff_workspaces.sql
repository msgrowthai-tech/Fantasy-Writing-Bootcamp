create table if not exists public.fwb_staff_profiles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  role text not null check (role in ('owner','manager','sales','coach')),
  display_name text not null check (btrim(display_name) <> ''),
  sales_role text check (sales_role in ('closer','setter')),
  coach_key text,
  active boolean not null default true,
  required_weekdays integer[] not null default array[1,2,3,4,5],
  check ((role = 'sales') = (sales_role is not null)),
  check ((role = 'coach') = (coach_key is not null)),
  check (coach_key is null or btrim(coach_key) <> ''),
  check (required_weekdays <@ array[0,1,2,3,4,5,6])
);

create table if not exists public.fwb_eod_reports (
  user_id uuid not null references public.fwb_staff_profiles(user_id),
  report_date date not null check (report_date >= date '2026-11-28'),
  sales_role text not null check (sales_role in ('closer','setter')),
  rep_name text not null,
  metrics jsonb not null check (jsonb_typeof(metrics) = 'object'),
  notes text not null default '',
  updated_at timestamptz not null default now(),
  primary key (user_id, report_date)
);
create index if not exists fwb_eod_reports_date_idx on public.fwb_eod_reports(report_date);

alter table public.fwb_staff_profiles enable row level security;
alter table public.fwb_eod_reports enable row level security;
revoke all on public.fwb_staff_profiles, public.fwb_eod_reports from anon, authenticated;
grant select on public.fwb_staff_profiles to service_role;
grant select, insert, update on public.fwb_eod_reports to service_role;
