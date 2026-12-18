-- Staff portal setup. Run once in the Supabase dashboard: SQL Editor -> New query -> paste -> Run.
-- The website reads and writes these tables only from its server, using the
-- service-role key. Row-level security is on with no policies, so browsers
-- using the public key can't read or change anything here.

create table if not exists public.staff_profiles (
  user_id     uuid primary key references auth.users (id) on delete cascade,
  full_name   text not null,
  designation text not null default '',
  email       text not null,
  phone       text,
  joined_on   date,
  active      boolean not null default true,
  created_at  timestamptz not null default now()
);

-- Who used the staff area and when. Holds no file names, client names or invoice data.
create table if not exists public.staff_activity (
  id         bigint generated always as identity primary key,
  user_id    uuid references auth.users (id) on delete set null,
  event      text not null,
  tool       text,
  created_at timestamptz not null default now()
);

alter table public.staff_profiles enable row level security;
alter table public.staff_activity enable row level security;

revoke all on public.staff_profiles from anon, authenticated;
revoke all on public.staff_activity from anon, authenticated;
