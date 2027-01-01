-- Task management, seventh script: noticeboard, greetings, appreciation and
-- birthdays. Run once in the Supabase SQL Editor, after the earlier scripts.
-- It only adds; no existing data is changed.

-- Day and month only; the year is never asked.
alter table public.staff_profiles add column if not exists birth_day smallint;
alter table public.staff_profiles add column if not exists birth_month smallint;

create table if not exists public.staff_notices (
  id         uuid primary key default gen_random_uuid(),
  kind       text not null check (kind in ('notice', 'holiday', 'greeting')),
  title      text not null,
  body       text not null default '',
  starts_on  date not null,
  ends_on    date not null,
  -- Shown again on the same days every year.
  yearly     boolean not null default false,
  created_by text not null default '',
  created_at timestamptz not null default now()
);
alter table public.staff_notices enable row level security;
revoke all on public.staff_notices from anon, authenticated;

create table if not exists public.staff_appreciations (
  id         uuid primary key default gen_random_uuid(),
  task_id    uuid references public.tasks (id) on delete set null,
  task_title text not null,
  from_id    uuid not null,
  from_name  text not null,
  to_id      uuid not null references public.staff_profiles (user_id) on delete cascade,
  message    text not null default '',
  created_at timestamptz not null default now(),
  unique (task_id, from_id)
);
alter table public.staff_appreciations enable row level security;
revoke all on public.staff_appreciations from anon, authenticated;

-- Starting greetings. Change or delete any of them under Noticeboard > Manage.
-- Dates for the festivals that move are for 2027 only.
insert into public.staff_notices (kind, title, body, starts_on, ends_on, yearly, created_by)
select 'greeting', v.title, v.body, v.starts_on::date, v.ends_on::date, v.yearly, 'Starter greeting'
from (values
  ('Happy New Year!', 'Wishing you a healthy and successful year ahead.', '2027-01-01', '2027-01-01', true),
  ('Happy Republic Day!', '', '2027-01-26', '2027-01-26', true),
  ('Eid Mubarak!', 'Warm wishes on Id-ul-Fitr.', '2027-03-10', '2027-03-10', false),
  ('Happy Vishu!', 'May the year ahead be bright and prosperous.', '2027-04-15', '2027-04-15', false),
  ('Eid Mubarak!', 'Warm wishes on Bakrid.', '2027-05-17', '2027-05-17', false),
  ('Happy Independence Day!', '', '2027-08-15', '2027-08-15', true),
  ('Happy Onam!', 'Wishing you and your family a joyful Onam.', '2027-09-12', '2027-09-13', false),
  ('Happy Gandhi Jayanti', '', '2027-10-02', '2027-10-02', true),
  ('Happy Deepavali!', 'Wishing you light and happiness.', '2027-10-28', '2027-10-29', false),
  ('Happy Kerala Piravi!', '', '2027-11-01', '2027-11-01', true),
  ('Merry Christmas!', 'Wishing you peace and joy.', '2027-12-25', '2027-12-25', true)
) as v(title, body, starts_on, ends_on, yearly)
where not exists (select 1 from public.staff_notices);
