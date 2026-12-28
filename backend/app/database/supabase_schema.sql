-- ============================================================================
-- AI Clip Studio — Supabase PostgreSQL Schema & Row-Level Security Policies
-- Paste this into Supabase SQL Editor to mirror the local SQLite database.
-- ============================================================================

create extension if not exists "pgcrypto";

-- 1. Users (maps cleanly to Supabase auth.users)
create table if not exists public.users (
  id uuid primary key references auth.users(id) on delete cascade,
  email text unique not null,
  display_name text not null default '',
  avatar_url text default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 2. User Settings (CPU-safe defaults for 16 GB RAM / Intel i5)
create table if not exists public.user_settings (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null unique references public.users(id) on delete cascade,
  whisper_model text not null default 'base',
  ollama_model text not null default 'qwen2.5:3b',
  cpu_threads integer not null default 4 check (cpu_threads between 1 and 32),
  max_concurrent_jobs integer not null default 1 check (max_concurrent_jobs between 1 and 4),
  default_caption_preset text not null default 'bold',
  output_width integer not null default 1080,
  output_height integer not null default 1920,
  normalize_audio boolean not null default true,
  updated_at timestamptz not null default now()
);

-- 3. Projects
create table if not exists public.projects (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.users(id) on delete cascade,
  name text not null,
  description text not null default '',
  status text not null default 'active',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 4. Video Sources (YouTube Research Library — reference URLs only)
create table if not exists public.video_sources (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.users(id) on delete cascade,
  project_id uuid references public.projects(id) on delete set null,
  youtube_url text not null,
  title text not null,
  channel_name text not null default '',
  thumbnail_url text default '',
  description text default '',
  duration_text text default '',
  published_text text default '',
  category text not null default 'General',
  search_query text default '',
  notes text default '',
  saved boolean not null default true,
  created_at timestamptz not null default now()
);

-- 5. Videos (Authorized local source files only)
create table if not exists public.videos (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.users(id) on delete cascade,
  project_id uuid references public.projects(id) on delete set null,
  filename text not null,
  file_path text not null,
  mime_type text not null default 'video/mp4',
  file_size_bytes bigint not null default 0,
  duration_sec double precision not null default 0,
  width integer not null default 0,
  height integer not null default 0,
  fps double precision not null default 30,
  language text default '',
  authorized_source boolean not null default false,
  status text not null default 'uploaded',
  created_at timestamptz not null default now()
);

-- 6. Transcripts
create table if not exists public.transcripts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.users(id) on delete cascade,
  video_id uuid not null unique references public.videos(id) on delete cascade,
  language text not null default 'en',
  engine text not null default 'faster-whisper',
  full_text text not null default '',
  segments_json jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now()
);

-- 7. Scenes
create table if not exists public.scenes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.users(id) on delete cascade,
  video_id uuid not null references public.videos(id) on delete cascade,
  scene_index integer not null,
  start_sec double precision not null,
  end_sec double precision not null,
  duration_sec double precision not null,
  visual_note text default '',
  frame_path text default '',
  created_at timestamptz not null default now()
);

-- 8. Highlights (0-100 editorial rubric, never virality guarantee)
create table if not exists public.highlights (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.users(id) on delete cascade,
  video_id uuid not null references public.videos(id) on delete cascade,
  title text not null,
  rationale text not null default '',
  start_sec double precision not null,
  end_sec double precision not null,
  duration_sec double precision not null,
  score integer not null check (score between 0 and 100),
  sub_scores_json jsonb not null default '{}'::jsonb,
  transcript_excerpt text not null default '',
  status text not null default 'pending',
  created_at timestamptz not null default now()
);

-- 9. Clips
create table if not exists public.clips (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.users(id) on delete cascade,
  project_id uuid references public.projects(id) on delete set null,
  video_id uuid references public.videos(id) on delete set null,
  highlight_id uuid references public.highlights(id) on delete set null,
  title text not null,
  start_sec double precision not null,
  end_sec double precision not null,
  crop_offset_x double precision not null default 0,
  caption_preset text not null default 'bold',
  subtitles_json jsonb not null default '[]'::jsonb,
  shorts_title text not null default '',
  description text not null default '',
  hashtags_json jsonb not null default '[]'::jsonb,
  thumbnail_text text not null default '',
  category text not null default 'Education',
  suggested_audience text not null default 'General creators',
  include_intro boolean not null default false,
  include_outro boolean not null default false,
  normalize_audio boolean not null default true,
  output_path text default '',
  status text not null default 'draft',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 10. Processing Jobs
create table if not exists public.processing_jobs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.users(id) on delete cascade,
  video_id uuid references public.videos(id) on delete set null,
  clip_id uuid references public.clips(id) on delete set null,
  job_type text not null,
  status text not null default 'queued',
  progress integer not null default 0 check (progress between 0 and 100),
  step_message text not null default 'Queued',
  retry_count integer not null default 0,
  error_message text default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 11. YouTube Accounts (never store passwords or raw secrets)
create table if not exists public.youtube_accounts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.users(id) on delete cascade,
  channel_id text not null,
  channel_title text not null,
  channel_handle text default '',
  subscriber_label text default '',
  connected boolean not null default false,
  connected_at timestamptz,
  created_at timestamptz not null default now()
);

-- 12. Publishing History (explicit approval required before upload)
create table if not exists public.publishing_history (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.users(id) on delete cascade,
  clip_id uuid references public.clips(id) on delete set null,
  youtube_account_id uuid references public.youtube_accounts(id) on delete set null,
  final_title text not null,
  final_description text not null default '',
  privacy_status text not null default 'private',
  approved_by_user_at timestamptz,
  youtube_video_id text default '',
  status text not null default 'draft',
  error_message text default '',
  created_at timestamptz not null default now()
);

-- ============================================================================
-- Enable Row-Level Security (RLS) on every table for multi-user isolation
-- ============================================================================
alter table public.users enable row level security;
alter table public.user_settings enable row level security;
alter table public.projects enable row level security;
alter table public.video_sources enable row level security;
alter table public.videos enable row level security;
alter table public.transcripts enable row level security;
alter table public.scenes enable row level security;
alter table public.highlights enable row level security;
alter table public.clips enable row level security;
alter table public.processing_jobs enable row level security;
alter table public.youtube_accounts enable row level security;
alter table public.publishing_history enable row level security;

create policy "users_own_profile" on public.users for all using (auth.uid() = id);
create policy "settings_own_rows" on public.user_settings for all using (auth.uid() = user_id);
create policy "projects_own_rows" on public.projects for all using (auth.uid() = user_id);
create policy "sources_own_rows" on public.video_sources for all using (auth.uid() = user_id);
create policy "videos_own_rows" on public.videos for all using (auth.uid() = user_id);
create policy "transcripts_own_rows" on public.transcripts for all using (auth.uid() = user_id);
create policy "scenes_own_rows" on public.scenes for all using (auth.uid() = user_id);
create policy "highlights_own_rows" on public.highlights for all using (auth.uid() = user_id);
create policy "clips_own_rows" on public.clips for all using (auth.uid() = user_id);
create policy "jobs_own_rows" on public.processing_jobs for all using (auth.uid() = user_id);
create policy "yt_accounts_own_rows" on public.youtube_accounts for all using (auth.uid() = user_id);
create policy "publish_own_rows" on public.publishing_history for all using (auth.uid() = user_id);
