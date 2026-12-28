from functools import lru_cache
from pathlib import Path
from pydantic_settings import BaseSettings, SettingsConfigDict

class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")
    dev_owner_id: str = "00000000-0000-0000-0000-000000000001"
    supabase_url: str = ""
    supabase_service_role_key: str = ""
    youtube_api_key: str = ""
    tavily_api_key: str = ""
    ollama_base_url: str = "http://localhost:11434"
    litellm_model: str = "ollama/qwen3.5:4b"
    whisper_model: str = "base"
    whisper_device: str = "cpu"
    whisper_compute_type: str = "int8"
    ffmpeg_path: str = "ffmpeg"
    ffprobe_path: str = "ffprobe"
    media_dir: str = "./media"
    max_upload_mb: int = 1024

    @property
    def media_path(self):
        p = Path(self.media_dir).resolve()
        p.mkdir(parents=True, exist_ok=True)
        return p

@lru_cache
def get_settings():
    return Settings()

settings = get_settings()
