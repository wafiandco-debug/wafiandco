-- Task management setup. Run once in the Supabase dashboard, after staff-portal.sql:
-- SQL Editor -> New query -> paste -> Run.
-- As with the staff tables, only the website's server can read or change these:
-- row-level security is on with no policies.

alter table public.staff_profiles
  add column if not exists role text not null default 'staff'
  check (role in ('super_admin', 'manager', 'staff'));

create table if not exists public.task_groups (
  id         uuid primary key default gen_random_uuid(),
  name       text not null unique,
  created_at timestamptz not null default now()
);

create table if not exists public.checklist_presets (
  id         uuid primary key default gen_random_uuid(),
  group_id   uuid not null references public.task_groups (id) on delete cascade,
  name       text not null,
  items      jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now(),
  unique (group_id, name)
);

-- A monthly repeating task. A copy is created for each new month.
create table if not exists public.task_series (
  id          uuid primary key default gen_random_uuid(),
  title       text not null,
  client_name text not null default '',
  notes       text not null default '',
  group_id    uuid references public.task_groups (id) on delete set null,
  preset_name text not null default '',
  assignee_id uuid references public.staff_profiles (user_id) on delete set null,
  items       jsonb not null default '[]'::jsonb,
  due_day     int not null check (due_day between 1 and 31),
  last_period text not null,
  active      boolean not null default true,
  created_at  timestamptz not null default now()
);

create table if not exists public.tasks (
  id                uuid primary key default gen_random_uuid(),
  title             text not null,
  client_name       text not null default '',
  notes             text not null default '',
  group_id          uuid references public.task_groups (id) on delete set null,
  preset_name       text not null default '',
  assignee_id       uuid references public.staff_profiles (user_id) on delete set null,
  created_by_name   text not null default '',
  due_date          date,
  status            text not null default 'open' check (status in ('open', 'completed')),
  completed_at      timestamptz,
  completed_by_name text,
  series_id         uuid references public.task_series (id) on delete set null,
  period            text,
  created_at        timestamptz not null default now(),
  unique (series_id, period)
);

create table if not exists public.task_checklist_items (
  id           uuid primary key default gen_random_uuid(),
  task_id      uuid not null references public.tasks (id) on delete cascade,
  position     int not null,
  label        text not null,
  done         boolean not null default false,
  done_by_name text,
  done_at      timestamptz
);

create table if not exists public.task_events (
  id         bigint generated always as identity primary key,
  task_id    uuid not null references public.tasks (id) on delete cascade,
  actor_name text not null,
  kind       text not null,
  detail     text not null default '',
  created_at timestamptz not null default now()
);

create index if not exists tasks_assignee_idx on public.tasks (assignee_id, status);
create index if not exists tasks_status_idx on public.tasks (status, completed_at);
create index if not exists task_items_task_idx on public.task_checklist_items (task_id);
create index if not exists task_events_task_idx on public.task_events (task_id);
create index if not exists task_events_kind_idx on public.task_events (kind, created_at);

alter table public.task_groups enable row level security;
alter table public.checklist_presets enable row level security;
alter table public.task_series enable row level security;
alter table public.tasks enable row level security;
alter table public.task_checklist_items enable row level security;
alter table public.task_events enable row level security;

revoke all on public.task_groups, public.checklist_presets, public.task_series,
  public.tasks, public.task_checklist_items, public.task_events from anon, authenticated;

insert into public.task_groups (name)
values ('GST'), ('Income Tax'), ('Audit'), ('ROC'), ('Accounting'), ('Startup Services')
on conflict (name) do nothing;
