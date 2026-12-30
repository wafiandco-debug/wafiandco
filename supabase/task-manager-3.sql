-- Phone and desktop notifications. Run once in the Supabase dashboard, after
-- task-manager-2.sql: SQL Editor -> New query -> paste -> Run.
-- It deletes no data, and running it again changes nothing.

create table if not exists public.push_subscriptions (
  endpoint   text primary key,
  user_id    uuid not null references public.staff_profiles (user_id) on delete cascade,
  p256dh     text not null,
  auth       text not null,
  created_at timestamptz not null default now()
);
create index if not exists push_subscriptions_user_idx on public.push_subscriptions (user_id);
alter table public.push_subscriptions enable row level security;
revoke all on public.push_subscriptions from anon, authenticated;
