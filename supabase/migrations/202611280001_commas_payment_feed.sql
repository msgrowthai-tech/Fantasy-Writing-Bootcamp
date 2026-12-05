-- Isolate provider data from the manually maintained historical records.
create table if not exists public.fwb_commas_payments (
  transaction_id text primary key check (btrim(transaction_id) <> ''),
  paid_at timestamptz not null,
  gross_amount numeric(14,2) not null check (gross_amount > 0),
  currency text not null default 'USD' check (currency = 'USD'),
  payer_email text,
  payer_name text,
  product_name text,
  processing_fee numeric(14,2) check (processing_fee >= 0),
  net_received numeric(14,2),
  check (processing_fee is null or processing_fee <= gross_amount)
);

alter table public.fwb_commas_payments enable row level security;
revoke all on public.fwb_commas_payments from anon, authenticated;
grant select on public.fwb_commas_payments to service_role;
