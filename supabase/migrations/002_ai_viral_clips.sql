-- ============================================================================
-- AI Clip Studio — Automated Viral Clipping Agent Schema & Storage Migration
-- Run after supabase/schema.sql in your Supabase project SQL Editor.
-- ============================================================================

create extension if not exists "pgcrypto";

-- 1. Automated AI Clip Projects (survives Render web restarts)
create table if not exists public.ai_clip_projects (
  id uuid primary key default gen_random_uuid(),
  external_job_id text not null unique,
  owner_id uuid not null,
  user_key text not null default 'guest',
  source_url text,
  source_kind text not null default 'upload'
    check (source_kind in ('upload', 'direct_url', 'library')),
  source_storage_path text,
  title text not null default '',
  language text not null default 'auto',
  duration_sec numeric(10, 2) not null default 0,
  width integer not null default 0,
  height integer not null default 0,
  fps numeric(6, 2) not null default 0,
  status text not null default 'queued'
    check (status in (
      'queued',
      'extracting_metadata',
      'transcribing',
      'detecting_scenes',
      'analyzing_vision',
      'detecting_moments',
      'rendering_clips',
      'completed',
      'failed'
    )),
  progress integer not null default 0 check (progress >= 0 and progress <= 100),
  stage_message text not null default '',
  transcript_source text not null default 'none',
  transcript_json jsonb not null default '[]'::jsonb,
  model_used text,
  error_message text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_ai_clip_projects_owner_created
  on public.ai_clip_projects (owner_id, created_at desc);

create index if not exists idx_ai_clip_projects_status
  on public.ai_clip_projects (status, created_at asc);

-- 2. Ranked Viral Moments (7-factor engagement-potential scoring + penalties)
create table if not exists public.ai_clip_moments (
  id uuid primary key default gen_random_uuid(),
  external_moment_id text not null unique,
  external_job_id text not null references public.ai_clip_projects (external_job_id) on delete cascade,
  owner_id uuid not null,
  user_key text not null default 'guest',
  title text not null default '',
  hook text not null default '',
  description text not null default '',
  hashtags text[] not null default '{}',
  seo_keywords text[] not null default '{}',
  reason text not null default '',
  start_sec numeric(10, 2) not null,
  end_sec numeric(10, 2) not null,
  duration_sec numeric(10, 2) not null,
  engagement_score integer not null default 70 check (engagement_score >= 0 and engagement_score <= 100),
  score_breakdown jsonb not null default '{}'::jsonb,
  penalties text[] not null default '{}',
  created_at timestamptz not null default now()
);

create index if not exists idx_ai_clip_moments_job_score
  on public.ai_clip_moments (external_job_id, engagement_score desc);

-- 3. Rendered & ffprobe-Validated MP4 Clips (private Supabase Storage paths)
create table if not exists public.ai_generated_clips (
  id uuid primary key default gen_random_uuid(),
  external_clip_id text not null unique,
  external_moment_id text references public.ai_clip_moments (external_moment_id) on delete set null,
  external_job_id text not null references public.ai_clip_projects (external_job_id) on delete cascade,
  owner_id uuid not null,
  user_key text not null default 'guest',
  title text not null default '',
  start_sec numeric(10, 2) not null,
  end_sec numeric(10, 2) not null,
  duration_sec numeric(10, 2) not null,
  width integer not null default 1080,
  height integer not null default 1920,
  file_size_bytes bigint not null default 0,
  storage_path text,
  local_url text,
  validated boolean not null default false,
  status text not null default 'completed'
    check (status in ('pending', 'rendering', 'completed', 'failed')),
  created_at timestamptz not null default now()
);

create index if not exists idx_ai_generated_clips_owner_created
  on public.ai_generated_clips (owner_id, created_at desc);

-- Automatic updated_at trigger
create or replace function public.set_ai_clip_projects_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists trg_ai_clip_projects_updated_at on public.ai_clip_projects;
create trigger trg_ai_clip_projects_updated_at
  before update on public.ai_clip_projects
  for each row execute function public.set_ai_clip_projects_updated_at();

-- Strict Row Level Security (users can only read/write their own rows; service_role bypasses)
alter table public.ai_clip_projects enable row level security;
alter table public.ai_clip_moments enable row level security;
alter table public.ai_generated_clips enable row level security;

drop policy if exists ai_clip_projects_owner_all on public.ai_clip_projects;
create policy ai_clip_projects_owner_all on public.ai_clip_projects
  for all using (auth.uid() = owner_id) with check (auth.uid() = owner_id);

drop policy if exists ai_clip_moments_owner_all on public.ai_clip_moments;
create policy ai_clip_moments_owner_all on public.ai_clip_moments
  for all using (auth.uid() = owner_id) with check (auth.uid() = owner_id);

drop policy if exists ai_generated_clips_owner_all on public.ai_generated_clips;
create policy ai_generated_clips_owner_all on public.ai_generated_clips
  for all using (auth.uid() = owner_id) with check (auth.uid() = owner_id);

-- Private Supabase Storage bucket for source videos & rendered MP4 clips (signed URLs only)
insert into storage.buckets (id, name, public)
values ('ai-clips', 'ai-clips', false)
on conflict (id) do nothing;

drop policy if exists ai_clips_bucket_owner_read on storage.objects;
create policy ai_clips_bucket_owner_read on storage.objects
  for select using (
    bucket_id = 'ai-clips'
    and auth.uid() is not null
    and (storage.foldername(name))[1] = auth.uid()::text
  );

drop policy if exists ai_clips_bucket_owner_write on storage.objects;
create policy ai_clips_bucket_owner_write on storage.objects
  for insert with check (
    bucket_id = 'ai-clips'
    and auth.uid() is not null
    and (storage.foldername(name))[1] = auth.uid()::text
  );
