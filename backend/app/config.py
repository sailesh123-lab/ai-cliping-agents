"""Application settings loaded from environment variables with safe CPU defaults."""

from pathlib import Path
from typing import List

from pydantic import Field
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=(".env", "../.env"),
        env_file_encoding="utf-8",
        extra="ignore",
    )

    # Server
    app_name: str = "AI Clip Studio API"
    api_host: str = "127.0.0.1"
    api_port: int = 8000
    debug: bool = True
    secret_key: str = Field(default="dev-only-change-before-production")
    allowed_origins: str = "http://localhost:3000,http://localhost:5173,tauri://localhost"
    storage_root: str = "../storage"

    # Database
    database_url: str = "sqlite:///../storage/ai_clip_studio.db"
    supabase_url: str = ""
    supabase_anon_key: str = ""
    supabase_service_role_key: str = ""
    enable_supabase_sync: bool = False

    # Local AI (16 GB RAM / Intel i5 CPU optimized defaults)
    whisper_model: str = "base"
    whisper_device: str = "cpu"
    whisper_compute_type: str = "int8"
    ollama_base_url: str = "http://127.0.0.1:11434"
    ollama_model: str = "qwen2.5:3b"
    embedding_model: str = "all-MiniLM-L6-v2"
    max_concurrent_jobs: int = 1
    cpu_threads: int = 4

    # FFmpeg
    ffmpeg_path: str = "ffmpeg"
    ffprobe_path: str = "ffprobe"
    ffmpeg_preset: str = "veryfast"
    default_output_width: int = 1080
    default_output_height: int = 1920
    enable_audio_normalization: bool = True

    # YouTube Data API v3 & OAuth 2.0
    youtube_api_key: str = ""
    google_client_id: str = ""
    google_client_secret: str = ""
    google_redirect_uri: str = "http://localhost:8000/api/youtube/oauth/callback"

    # Upload security
    max_upload_mb: int = 1024
    allowed_video_extensions: tuple[str, ...] = (".mp4", ".mov", ".mkv", ".avi", ".webm")

    @property
    def cors_origins(self) -> List[str]:
        return [o.strip() for o in self.allowed_origins.split(",") if o.strip()]

    @property
    def storage_dir(self) -> Path:
        path = Path(self.storage_root).resolve()
        path.mkdir(parents=True, exist_ok=True)
        for sub in ("uploads", "audio", "frames", "exports", "subtitles", "temp"):
            (path / sub).mkdir(parents=True, exist_ok=True)
        return path


settings = Settings()
