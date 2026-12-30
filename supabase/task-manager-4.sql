-- Repeat frequency and creation day. Run once in the Supabase dashboard, after
-- task-manager-3.sql: SQL Editor -> New query -> paste -> Run.
-- It deletes no data, and running it again changes nothing. Tasks that already
-- repeat stay monthly, made on day 1.

alter table public.task_series add column if not exists frequency text not null default 'monthly';
alter table public.task_series add column if not exists create_month int not null default 1;
alter table public.task_series add column if not exists create_day int not null default 1;
alter table public.task_series add column if not exists due_month int not null default 1;

alter table public.task_series drop constraint if exists task_series_frequency_check;
alter table public.task_series add constraint task_series_frequency_check
  check (frequency in ('monthly', 'quarterly', 'half-yearly', 'yearly'));

alter table public.task_series drop constraint if exists task_series_schedule_check;
alter table public.task_series add constraint task_series_schedule_check
  check (create_month between 1 and 12 and due_month between 1 and 12 and create_day between 1 and 31);
