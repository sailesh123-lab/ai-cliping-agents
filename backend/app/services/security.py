"""Security helpers for safe file paths, extension allowlists, and YouTube URL checks."""

from __future__ import annotations

import re
from pathlib import Path
from urllib.parse import urlparse

from app.config import settings

FILENAME_SAFE_RE = re.compile(r"[^A-Za-z0-9._-]+")
YOUTUBE_HOSTS = {"youtube.com", "www.youtube.com", "m.youtube.com", "youtu.be"}


def sanitize_filename(name: str) -> str:
    clean = FILENAME_SAFE_RE.sub("_", Path(name).name).strip("._")
    return clean or "video.mp4"


def validate_video_extension(filename: str) -> str:
    ext = Path(filename).suffix.lower()
    if ext not in settings.allowed_video_extensions:
        allowed = ", ".join(settings.allowed_video_extensions)
        raise ValueError(f"Unsupported video format '{ext}'. Allowed formats: {allowed}")
    return ext


def resolve_safe_path(base_dir: Path, target_name: str) -> Path:
    """Prevent directory traversal outside the approved storage directory."""
    base = base_dir.resolve()
    candidate = (base / target_name).resolve()
    if not str(candidate).startswith(str(base)):
        raise ValueError("Unsafe file path detected.")
    return candidate


def is_valid_youtube_url(url: str) -> bool:
    try:
        parsed = urlparse(url.strip())
    except ValueError:
        return False
    return parsed.scheme in {"http", "https"} and (parsed.hostname or "").lower() in YOUTUBE_HOSTS
