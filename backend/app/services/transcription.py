"""Speech transcription using Faster-Whisper (CPU int8 optimized) plus SRT export."""

from __future__ import annotations

import logging
from pathlib import Path
from typing import Any, Dict, List

from app.config import settings

logger = logging.getLogger(__name__)


def format_srt_timestamp(seconds: float) -> str:
    ms_total = max(0, int(round(seconds * 1000)))
    hours, rem = divmod(ms_total, 3_600_000)
    minutes, rem = divmod(rem, 60_000)
    secs, ms = divmod(rem, 1000)
    return f"{hours:02d}:{minutes:02d}:{secs:02d},{ms:03d}"


def build_srt(segments: List[Dict[str, Any]]) -> str:
    lines: List[str] = []
    for idx, seg in enumerate(segments, start=1):
        start = format_srt_timestamp(float(seg.get("start", 0.0)))
        end = format_srt_timestamp(float(seg.get("end", 0.0)))
        text = str(seg.get("text", "")).strip()
        if not text:
            continue
        lines.append(f"{idx}\n{start} --> {end}\n{text}\n")
    return "\n".join(lines).strip() + "\n"


def transcribe_audio_file(
    audio_path: Path,
    model_size: str | None = None,
    language: str | None = None,
) -> Dict[str, Any]:
    """Run Faster-Whisper locally on CPU with int8 quantization for 16 GB RAM laptops."""
    if not audio_path.exists():
        raise FileNotFoundError(f"Audio file not found: {audio_path}")

    from faster_whisper import WhisperModel

    chosen_model = model_size or settings.whisper_model
    logger.info(
        "Loading Faster-Whisper model=%s device=%s compute=%s threads=%d",
        chosen_model,
        settings.whisper_device,
        settings.whisper_compute_type,
        settings.cpu_threads,
    )

    model = WhisperModel(
        chosen_model,
        device=settings.whisper_device,
        compute_type=settings.whisper_compute_type,
        cpu_threads=settings.cpu_threads,
    )

    raw_segments, info = model.transcribe(
        str(audio_path),
        language=language,
        vad_filter=True,
        beam_size=1,
        word_timestamps=False,
    )

    segments: List[Dict[str, Any]] = []
    text_parts: List[str] = []
    for seg in raw_segments:
        cleaned = seg.text.strip()
        if cleaned:
            segments.append({"start": round(seg.start, 2), "end": round(seg.end, 2), "text": cleaned})
            text_parts.append(cleaned)

    return {
        "language": info.language or "en",
        "language_probability": round(float(info.language_probability or 0.0), 3),
        "engine": f"faster-whisper:{chosen_model}",
        "full_text": " ".join(text_parts),
        "segments": segments,
    }
