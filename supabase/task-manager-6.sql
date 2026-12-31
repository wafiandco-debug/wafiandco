-- Task management, sixth script: "Waiting for client" and reminders.
-- Run once in the Supabase SQL Editor, after the earlier task-manager scripts.
-- It only adds; no existing data is changed.

-- Set while a task is held up for something from the client.
alter table public.tasks add column if not exists waiting_since date;
alter table public.tasks add column if not exists waiting_note text not null default '';

-- Which reminders have gone out, so that none is sent twice.
create table if not exists public.reminder_log (
  key     text primary key,
  sent_at timestamptz not null default now()
);
alter table public.reminder_log enable row level security;
revoke all on public.reminder_log from anon, authenticated;
