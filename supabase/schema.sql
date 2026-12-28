-- ============================================================================
-- SaileshGPT Review-First Viral Clipping Pipeline — Supabase Postgres Schema
-- Run this script once in your Supabase project SQL Editor.
-- ============================================================================

create extension if not exists "pgcrypto";

-- 1. Clip Jobs (discovery metadata + permission & processing status)
create table if not exists public.clip_jobs (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null,
  video_id text not null,
  video_url text not null,
  title text not null default '',
  channel_title text not null default '',
  status text not null default 'permission_required'
    check (status in ('permission_required', 'source_uploaded', 'analyzed', 'failed')),
  permission_status text not null default 'pending'
    check (permission_status in ('pending', 'needs_review', 'approved', 'rejected')),
  source_path text,
  source_filename text,
  source_bytes bigint,
  duration_sec numeric(10, 2),
  reviewer_note text,
  reviewed_by text,
  reviewed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_clip_jobs_owner_created
  on public.clip_jobs (owner_id, created_at desc);

create index if not exists idx_clip_jobs_owner_perm
  on public.clip_jobs (owner_id, permission_status);

-- 2. Permission Attestation & Review Audit Records
create table if not exists public.permission_records (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null,
  job_id uuid not null references public.clip_jobs (id) on delete cascade,
  basis text not null
    check (basis in ('owner', 'written_permission', 'creative_commons', 'public_domain', 'other')),
  evidence_text text not null,
  evidence_url text,
  attested boolean not null default false,
  review_status text not null default 'needs_review'
    check (review_status in ('needs_review', 'approved', 'rejected')),
  reviewer_note text,
  reviewed_by text,
  reviewed_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists idx_permission_records_job
  on public.permission_records (owner_id, job_id, created_at desc);

-- 3. AI-Generated Clip Candidates (requires human approval before render)
create table if not exists public.clip_candidates (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null,
  job_id uuid not null references public.clip_jobs (id) on delete cascade,
  title text not null,
  start_sec numeric(10, 2) not null,
  end_sec numeric(10, 2) not null,
  duration_sec numeric(10, 2) not null,
  score integer not null default 70 check (score >= 0 and score <= 100),
  hook text not null default '',
  rationale text not null default '',
  status text not null default 'pending'
    check (status in ('pending', 'approved', 'rejected', 'rendered')),
  reviewer_note text,
  reviewed_by text,
  reviewed_at timestamptz,
  output_path text,
  model_used text,
  created_at timestamptz not null default now()
);

create index if not exists idx_clip_candidates_job_score
  on public.clip_candidates (owner_id, job_id, score desc);

-- Automatic updated_at trigger for clip_jobs
create or replace function public.set_clip_jobs_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists trg_clip_jobs_updated_at on public.clip_jobs;
create trigger trg_clip_jobs_updated_at
  before update on public.clip_jobs
  for each row execute function public.set_clip_jobs_updated_at();

-- Enable Row Level Security (server-side service role bypasses RLS;
-- public/anon access is denied until you add authenticated JWT policies).
alter table public.clip_jobs enable row level security;
alter table public.permission_records enable row level security;
alter table public.clip_candidates enable row level security;
