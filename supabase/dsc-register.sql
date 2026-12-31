-- DSC register. Run once in the Supabase SQL Editor, after the staff portal and
-- task scripts. It only adds a table; nothing existing is changed.

create table if not exists public.dsc_register (
  id             uuid primary key default gen_random_uuid(),
  dsc_no         text not null unique,
  entity_code    text,
  entity_name    text not null default '',
  party_name     text not null,
  status         text not null default 'IN' check (status in ('IN', 'OUT')),
  inward_date    date,
  inward_by      text not null default '',
  outward_date   date,
  outward_by     text not null default '',
  expiry_date    date,
  -- Encrypted by the website; never stored as typed.
  pin_encrypted  text not null default '',
  updated_by_name text not null default '',
  updated_at     timestamptz not null default now(),
  created_at     timestamptz not null default now()
);

-- Only the website's server can read or write it.
alter table public.dsc_register enable row level security;
revoke all on public.dsc_register from anon, authenticated;
