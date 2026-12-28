"""Pydantic v2 request and response schemas for AI Clip Studio API."""

from __future__ import annotations

from typing import Dict, List, Literal, Optional

from pydantic import BaseModel, Field, field_validator

CaptionPreset = Literal["clean", "bold", "professional", "minimal", "highlighted"]


class ProjectCreate(BaseModel):
    name: str = Field(min_length=2, max_length=200)
    description: str = Field(default="", max_length=2000)


class ResearchSourceCreate(BaseModel):
    youtube_url: str = Field(min_length=10, max_length=500)
    title: str = Field(min_length=1, max_length=300)
    channel_name: str = ""
    thumbnail_url: str = ""
    description: str = ""
    duration_text: str = ""
    published_text: str = ""
    category: str = "General"
    search_query: str = ""
    notes: str = ""
    project_id: Optional[str] = None

    @field_validator("youtube_url")
    @classmethod
    def validate_youtube_url(cls, value: str) -> str:
        lower = value.strip().lower()
        if not any(host in lower for host in ("youtube.com/", "youtu.be/", "www.youtube.com/")):
            raise ValueError("URL must be a valid YouTube link.")
        return value.strip()


class YouTubeSearchRequest(BaseModel):
    query: str = Field(min_length=2, max_length=200)
    category: Optional[str] = None
    max_results: int = Field(default=10, ge=1, le=25)


class AnalyzeRequest(BaseModel):
    video_id: str
    whisper_model: Literal["tiny", "base", "small"] = "base"
    run_scene_detection: bool = True
    run_ollama_analysis: bool = True
    max_highlights: int = Field(default=6, ge=1, le=15)


class HighlightUpdate(BaseModel):
    start_sec: Optional[float] = Field(default=None, ge=0)
    end_sec: Optional[float] = Field(default=None, gt=0)
    status: Optional[Literal["pending", "approved", "rejected"]] = None
    title: Optional[str] = Field(default=None, max_length=240)


class RenderClipRequest(BaseModel):
    clip_id: str
    caption_preset: CaptionPreset = "bold"
    crop_offset_x: float = Field(default=0.0, ge=-0.5, le=0.5)
    normalize_audio: bool = True
    include_intro: bool = False
    include_outro: bool = False
    capcut_compatible: bool = True


class PublishDraftRequest(BaseModel):
    clip_id: str
    final_title: str = Field(min_length=1, max_length=100)
    final_description: str = Field(default="", max_length=5000)
    privacy_status: Literal["private", "unlisted", "public"] = "private"
    explicit_user_approval: bool = False


class SettingsUpdate(BaseModel):
    whisper_model: Literal["tiny", "base", "small"] = "base"
    ollama_model: str = "qwen2.5:3b"
    cpu_threads: int = Field(default=4, ge=1, le=32)
    max_concurrent_jobs: int = Field(default=1, ge=1, le=4)
    default_caption_preset: CaptionPreset = "bold"
    normalize_audio: bool = True


class TranscriptSegment(BaseModel):
    start: float
    end: float
    text: str


class HighlightCandidate(BaseModel):
    title: str
    start_sec: float
    end_sec: float
    duration_sec: float
    rationale: str
    score: int = Field(ge=0, le=100)
    sub_scores: Dict[str, int]
    transcript_excerpt: str


class ShortsMetadata(BaseModel):
    shorts_title: str
    description: str
    hashtags: List[str]
    thumbnail_text: str
    category: str
    suggested_audience: str
