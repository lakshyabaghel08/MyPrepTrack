-- ============================================================================
-- MyPrepTrack — Additive Unified Schema Migration
-- Safe to run on top of existing PREPTRACK (0001 + 0002) Supabase database.
-- Zero destructive changes: all existing UPSC tables and rows stay intact.
-- ============================================================================

-- 1. Extend profiles with unified app preferences
alter table public.profiles
  add column if not exists exam_track text not null default 'combined'
    check (exam_track in ('upsc', 'mppsc', 'combined')),
  add column if not exists density text not null default 'comfortable'
    check (density in ('comfortable', 'compact')),
  add column if not exists mppsc_settings jsonb not null default '{}'::jsonb;

-- 2. Forest sanctuary stats (single-row per user; no wither/dead trees)
create table if not exists public.forest_stats (
  user_id             uuid primary key references auth.users (id) on delete cascade,
  living_trees        int not null default 0 check (living_trees >= 0),
  total_focus_minutes numeric not null default 0 check (total_focus_minutes >= 0),
  today_focus_minutes numeric not null default 0 check (today_focus_minutes >= 0),
  best_day_minutes    numeric not null default 0 check (best_day_minutes >= 0),
  streak_days         int not null default 0 check (streak_days >= 0),
  last_focus_date     text not null default '',
  updated_at          timestamptz not null default now()
);

-- 3. MPPSC 2026 official syllabus progress (separate from UPSC syllabus_progress)
create table if not exists public.mppsc_syllabus_progress (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references auth.users (id) on delete cascade,
  node_id     text not null,
  status      text not null default 'not_started'
                check (status in ('not_started', 'in_progress', 'completed', 'revised')),
  notes       text not null default '',
  priority    text,
  target_date text,
  in_plan     boolean not null default false,
  updated_at  timestamptz not null default now(),
  unique (user_id, node_id)
);
create index if not exists idx_mppsc_syllabus_user
  on public.mppsc_syllabus_progress (user_id, status);

-- 4. Practice Engine user records (strictly partitioned by exam: 'mppsc' | 'upsc')
create table if not exists public.practice_tests (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references auth.users (id) on delete cascade,
  record_id   text not null,
  exam        text not null default 'mppsc' check (exam in ('mppsc', 'upsc')),
  payload     jsonb not null,
  updated_at  timestamptz not null default now(),
  unique (user_id, exam, record_id)
);

create table if not exists public.practice_attempts (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references auth.users (id) on delete cascade,
  record_id   text not null,
  exam        text not null default 'mppsc' check (exam in ('mppsc', 'upsc')),
  payload     jsonb not null,
  updated_at  timestamptz not null default now(),
  unique (user_id, exam, record_id)
);

create table if not exists public.practice_mistakes (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references auth.users (id) on delete cascade,
  record_id   text not null,
  exam        text not null default 'mppsc' check (exam in ('mppsc', 'upsc')),
  payload     jsonb not null,
  updated_at  timestamptz not null default now(),
  unique (user_id, exam, record_id)
);

create table if not exists public.practice_revisions (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references auth.users (id) on delete cascade,
  record_id   text not null,
  exam        text not null default 'mppsc' check (exam in ('mppsc', 'upsc')),
  payload     jsonb not null,
  updated_at  timestamptz not null default now(),
  unique (user_id, exam, record_id)
);

create table if not exists public.practice_question_overrides (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references auth.users (id) on delete cascade,
  record_id   text not null,
  exam        text not null default 'mppsc' check (exam in ('mppsc', 'upsc')),
  payload     jsonb not null,
  updated_at  timestamptz not null default now(),
  unique (user_id, exam, record_id)
);

-- Enable RLS
alter table public.forest_stats                enable row level security;
alter table public.mppsc_syllabus_progress     enable row level security;
alter table public.practice_tests              enable row level security;
alter table public.practice_attempts           enable row level security;
alter table public.practice_mistakes           enable row level security;
alter table public.practice_revisions          enable row level security;
alter table public.practice_question_overrides enable row level security;

grant select, insert, update, delete on all tables in schema public to authenticated;

do $$
declare
  t text;
begin
  foreach t in array array[
    'forest_stats', 'mppsc_syllabus_progress', 'practice_tests',
    'practice_attempts', 'practice_mistakes', 'practice_revisions',
    'practice_question_overrides'
  ] loop
    execute format('drop policy if exists %I_select on public.%I', t, t);
    execute format($f$
      create policy %I_select on public.%I
        for select to authenticated using (user_id = (select auth.uid()));
    $f$, t, t);
    execute format('drop policy if exists %I_insert on public.%I', t, t);
    execute format($f$
      create policy %I_insert on public.%I
        for insert to authenticated with check (user_id = (select auth.uid()));
    $f$, t, t);
    execute format('drop policy if exists %I_update on public.%I', t, t);
    execute format($f$
      create policy %I_update on public.%I
        for update to authenticated using (user_id = (select auth.uid()))
        with check (user_id = (select auth.uid()));
    $f$, t, t);
    execute format('drop policy if exists %I_delete on public.%I', t, t);
    execute format($f$
      create policy %I_delete on public.%I
        for delete to authenticated using (user_id = (select auth.uid()));
    $f$, t, t);
  end loop;
end $$;
