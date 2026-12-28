"""SQLAlchemy ORM models mirroring the 12-table Supabase PostgreSQL schema."""

from __future__ import annotations

import uuid
from datetime import datetime, timezone

from sqlalchemy import Boolean, DateTime, Float, ForeignKey, Integer, String, Text
from sqlalchemy.orm import Mapped, mapped_column

from app.database.connection import Base


def _new_id() -> str:
    return str(uuid.uuid4())


def _utcnow() -> datetime:
    return datetime.now(timezone.utc)


class User(Base):
    __tablename__ = "users"

    id: Mapped[str] = mapped_column(String(64), primary_key=True, default=_new_id)
    email: Mapped[str] = mapped_column(String(255), unique=True, index=True)
    display_name: Mapped[str] = mapped_column(String(255), default="Local Creator")
    avatar_url: Mapped[str] = mapped_column(Text, default="")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow)


class UserSettings(Base):
    __tablename__ = "user_settings"

    id: Mapped[str] = mapped_column(String(64), primary_key=True, default=_new_id)
    user_id: Mapped[str] = mapped_column(String(64), ForeignKey("users.id"), unique=True, index=True)
    whisper_model: Mapped[str] = mapped_column(String(32), default="base")
    ollama_model: Mapped[str] = mapped_column(String(64), default="qwen2.5:3b")
    cpu_threads: Mapped[int] = mapped_column(Integer, default=4)
    max_concurrent_jobs: Mapped[int] = mapped_column(Integer, default=1)
    default_caption_preset: Mapped[str] = mapped_column(String(32), default="bold")
    output_width: Mapped[int] = mapped_column(Integer, default=1080)
    output_height: Mapped[int] = mapped_column(Integer, default=1920)
    normalize_audio: Mapped[bool] = mapped_column(Boolean, default=True)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow, onupdate=_utcnow)


class Project(Base):
    __tablename__ = "projects"

    id: Mapped[str] = mapped_column(String(64), primary_key=True, default=_new_id)
    user_id: Mapped[str] = mapped_column(String(64), ForeignKey("users.id"), index=True)
    name: Mapped[str] = mapped_column(String(255))
    description: Mapped[str] = mapped_column(Text, default="")
    status: Mapped[str] = mapped_column(String(32), default="active")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow)


class VideoSource(Base):
    __tablename__ = "video_sources"

    id: Mapped[str] = mapped_column(String(64), primary_key=True, default=_new_id)
    user_id: Mapped[str] = mapped_column(String(64), ForeignKey("users.id"), index=True)
    project_id: Mapped[str | None] = mapped_column(String(64), ForeignKey("projects.id"), nullable=True)
    youtube_url: Mapped[str] = mapped_column(Text)
    title: Mapped[str] = mapped_column(String(300))
    channel_name: Mapped[str] = mapped_column(String(200), default="")
    thumbnail_url: Mapped[str] = mapped_column(Text, default="")
    description: Mapped[str] = mapped_column(Text, default="")
    duration_text: Mapped[str] = mapped_column(String(40), default="")
    published_text: Mapped[str] = mapped_column(String(80), default="")
    category: Mapped[str] = mapped_column(String(80), default="General")
    search_query: Mapped[str] = mapped_column(String(200), default="")
    notes: Mapped[str] = mapped_column(Text, default="")
    saved: Mapped[bool] = mapped_column(Boolean, default=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow)


class Video(Base):
    __tablename__ = "videos"

    id: Mapped[str] = mapped_column(String(64), primary_key=True, default=_new_id)
    user_id: Mapped[str] = mapped_column(String(64), ForeignKey("users.id"), index=True)
    project_id: Mapped[str | None] = mapped_column(String(64), ForeignKey("projects.id"), nullable=True)
    filename: Mapped[str] = mapped_column(String(300))
    file_path: Mapped[str] = mapped_column(Text)
    mime_type: Mapped[str] = mapped_column(String(80), default="video/mp4")
    file_size_bytes: Mapped[int] = mapped_column(Integer, default=0)
    duration_sec: Mapped[float] = mapped_column(Float, default=0.0)
    width: Mapped[int] = mapped_column(Integer, default=0)
    height: Mapped[int] = mapped_column(Integer, default=0)
    fps: Mapped[float] = mapped_column(Float, default=30.0)
    language: Mapped[str] = mapped_column(String(24), default="")
    authorized_source: Mapped[bool] = mapped_column(Boolean, default=False)
    status: Mapped[str] = mapped_column(String(32), default="uploaded")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow)


class Transcript(Base):
    __tablename__ = "transcripts"

    id: Mapped[str] = mapped_column(String(64), primary_key=True, default=_new_id)
    user_id: Mapped[str] = mapped_column(String(64), ForeignKey("users.id"), index=True)
    video_id: Mapped[str] = mapped_column(String(64), ForeignKey("videos.id"), unique=True, index=True)
    language: Mapped[str] = mapped_column(String(24), default="en")
    engine: Mapped[str] = mapped_column(String(64), default="faster-whisper")
    full_text: Mapped[str] = mapped_column(Text, default="")
    segments_json: Mapped[str] = mapped_column(Text, default="[]")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow)


class Scene(Base):
    __tablename__ = "scenes"

    id: Mapped[str] = mapped_column(String(64), primary_key=True, default=_new_id)
    user_id: Mapped[str] = mapped_column(String(64), ForeignKey("users.id"), index=True)
    video_id: Mapped[str] = mapped_column(String(64), ForeignKey("videos.id"), index=True)
    scene_index: Mapped[int] = mapped_column(Integer, default=0)
    start_sec: Mapped[float] = mapped_column(Float, default=0.0)
    end_sec: Mapped[float] = mapped_column(Float, default=0.0)
    duration_sec: Mapped[float] = mapped_column(Float, default=0.0)
    visual_note: Mapped[str] = mapped_column(Text, default="")
    frame_path: Mapped[str] = mapped_column(Text, default="")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow)


class Highlight(Base):
    __tablename__ = "highlights"

    id: Mapped[str] = mapped_column(String(64), primary_key=True, default=_new_id)
    user_id: Mapped[str] = mapped_column(String(64), ForeignKey("users.id"), index=True)
    video_id: Mapped[str] = mapped_column(String(64), ForeignKey("videos.id"), index=True)
    title: Mapped[str] = mapped_column(String(240))
    rationale: Mapped[str] = mapped_column(Text, default="")
    start_sec: Mapped[float] = mapped_column(Float)
    end_sec: Mapped[float] = mapped_column(Float)
    duration_sec: Mapped[float] = mapped_column(Float)
    score: Mapped[int] = mapped_column(Integer, default=0)
    sub_scores_json: Mapped[str] = mapped_column(Text, default="{}")
    transcript_excerpt: Mapped[str] = mapped_column(Text, default="")
    status: Mapped[str] = mapped_column(String(32), default="pending")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow)


class Clip(Base):
    __tablename__ = "clips"

    id: Mapped[str] = mapped_column(String(64), primary_key=True, default=_new_id)
    user_id: Mapped[str] = mapped_column(String(64), ForeignKey("users.id"), index=True)
    project_id: Mapped[str | None] = mapped_column(String(64), ForeignKey("projects.id"), nullable=True)
    video_id: Mapped[str | None] = mapped_column(String(64), ForeignKey("videos.id"), nullable=True)
    highlight_id: Mapped[str | None] = mapped_column(String(64), ForeignKey("highlights.id"), nullable=True)
    title: Mapped[str] = mapped_column(String(240))
    start_sec: Mapped[float] = mapped_column(Float, default=0.0)
    end_sec: Mapped[float] = mapped_column(Float, default=30.0)
    crop_offset_x: Mapped[float] = mapped_column(Float, default=0.0)
    caption_preset: Mapped[str] = mapped_column(String(32), default="bold")
    subtitles_json: Mapped[str] = mapped_column(Text, default="[]")
    shorts_title: Mapped[str] = mapped_column(String(120), default="")
    description: Mapped[str] = mapped_column(Text, default="")
    hashtags_json: Mapped[str] = mapped_column(Text, default="[]")
    thumbnail_text: Mapped[str] = mapped_column(String(120), default="")
    category: Mapped[str] = mapped_column(String(80), default="Education")
    suggested_audience: Mapped[str] = mapped_column(String(120), default="General creators")
    include_intro: Mapped[bool] = mapped_column(Boolean, default=False)
    include_outro: Mapped[bool] = mapped_column(Boolean, default=False)
    normalize_audio: Mapped[bool] = mapped_column(Boolean, default=True)
    output_path: Mapped[str] = mapped_column(Text, default="")
    status: Mapped[str] = mapped_column(String(32), default="draft")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow)


class ProcessingJob(Base):
    __tablename__ = "processing_jobs"

    id: Mapped[str] = mapped_column(String(64), primary_key=True, default=_new_id)
    user_id: Mapped[str] = mapped_column(String(64), ForeignKey("users.id"), index=True)
    video_id: Mapped[str | None] = mapped_column(String(64), ForeignKey("videos.id"), nullable=True)
    clip_id: Mapped[str | None] = mapped_column(String(64), ForeignKey("clips.id"), nullable=True)
    job_type: Mapped[str] = mapped_column(String(64))
    status: Mapped[str] = mapped_column(String(32), default="queued", index=True)
    progress: Mapped[int] = mapped_column(Integer, default=0)
    step_message: Mapped[str] = mapped_column(String(255), default="Queued")
    retry_count: Mapped[int] = mapped_column(Integer, default=0)
    error_message: Mapped[str] = mapped_column(Text, default="")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow, onupdate=_utcnow)


class YouTubeAccount(Base):
    __tablename__ = "youtube_accounts"

    id: Mapped[str] = mapped_column(String(64), primary_key=True, default=_new_id)
    user_id: Mapped[str] = mapped_column(String(64), ForeignKey("users.id"), index=True)
    channel_id: Mapped[str] = mapped_column(String(120))
    channel_title: Mapped[str] = mapped_column(String(200))
    channel_handle: Mapped[str] = mapped_column(String(120), default="")
    subscriber_label: Mapped[str] = mapped_column(String(80), default="")
    connected: Mapped[bool] = mapped_column(Boolean, default=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow)


class PublishingHistory(Base):
    __tablename__ = "publishing_history"

    id: Mapped[str] = mapped_column(String(64), primary_key=True, default=_new_id)
    user_id: Mapped[str] = mapped_column(String(64), ForeignKey("users.id"), index=True)
    clip_id: Mapped[str | None] = mapped_column(String(64), ForeignKey("clips.id"), nullable=True)
    youtube_account_id: Mapped[str | None] = mapped_column(
        String(64), ForeignKey("youtube_accounts.id"), nullable=True
    )
    final_title: Mapped[str] = mapped_column(String(120))
    final_description: Mapped[str] = mapped_column(Text, default="")
    privacy_status: Mapped[str] = mapped_column(String(24), default="private")
    approved_by_user_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    youtube_video_id: Mapped[str] = mapped_column(String(64), default="")
    status: Mapped[str] = mapped_column(String(32), default="draft")
    error_message: Mapped[str] = mapped_column(Text, default="")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow)
