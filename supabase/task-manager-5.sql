-- Who ticks each checklist item. Run once in the Supabase dashboard, after
-- task-manager-4.sql: SQL Editor -> New query -> paste -> Run.
-- It only adds columns and an index: no data is deleted or changed.

-- One entry per checklist item: 'manager', 'super_admin' (anyone in that
-- position), a staff member's id (that person), or null (whoever has the task).
alter table public.checklist_presets add column if not exists checkers jsonb not null default '[]'::jsonb;
alter table public.task_series add column if not exists checkers jsonb not null default '[]'::jsonb;
alter table public.task_checklist_items add column if not exists checker text;

alter table public.task_checklist_items
  add column if not exists done_by_id uuid references public.staff_profiles (user_id) on delete set null;

-- The person preparing a task while it sits with someone else for their step.
alter table public.tasks
  add column if not exists worker_id uuid references public.staff_profiles (user_id) on delete set null;

create index if not exists tasks_worker_idx on public.tasks (worker_id) where worker_id is not null;
