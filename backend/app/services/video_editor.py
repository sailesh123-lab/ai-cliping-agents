"""FFmpeg video processing engine: audio extraction, 9:16 1080x1920 reframing, 5 caption presets, CapCut-friendly MP4."""

from __future__ import annotations

import logging
import subprocess
from pathlib import Path
from typing import List

from app.config import settings

logger = logging.getLogger(__name__)

CAPTION_PRESET_STYLES = {
    "clean": "FontName=Arial,FontSize=15,PrimaryColour=&H00FFFFFF,OutlineColour=&H80000000,BorderStyle=1,Outline=2,Alignment=2,MarginV=120",
    "bold": "FontName=Arial Black,FontSize=19,PrimaryColour=&H00FFFFFF,OutlineColour=&H00000000,BorderStyle=1,Outline=4,Bold=1,Alignment=2,MarginV=150",
    "professional": "FontName=Calibri,FontSize=14,PrimaryColour=&H00F8FAFC,BackColour=&H99090C10,BorderStyle=3,Outline=1,Alignment=2,MarginV=110",
    "minimal": "FontName=Arial,FontSize=13,PrimaryColour=&H00E2E8F0,OutlineColour=&H00000000,BorderStyle=1,Outline=1,Alignment=2,MarginV=95",
    "highlighted": "FontName=Arial Black,FontSize=18,PrimaryColour=&H00EED322,OutlineColour=&H00000000,BorderStyle=1,Outline=3,Bold=1,Alignment=2,MarginV=145",
}


def build_audio_extract_cmd(input_video: Path, output_wav: Path) -> List[str]:
    return [
        settings.ffmpeg_path,
        "-y",
        "-i",
        str(input_video),
        "-vn",
        "-acodec",
        "pcm_s16le",
        "-ar",
        "16000",
        "-ac",
        "1",
        str(output_wav),
    ]


def build_vertical_clip_cmd(
    input_video: Path,
    output_mp4: Path,
    start_sec: float,
    end_sec: float,
    subtitle_srt: Path | None = None,
    caption_preset: str = "bold",
    crop_offset_x: float = 0.0,
    normalize_audio: bool = True,
) -> List[str]:
    """Build a CPU-safe, CapCut-compatible H.264/AAC 1080x1920 vertical FFmpeg command."""
    duration = max(1.0, end_sec - start_sec)
    width = settings.default_output_width
    height = settings.default_output_height
    offset = max(-0.5, min(0.5, crop_offset_x))

    # Scale to cover 1080x1920 then crop with user horizontal framing offset
    crop_expr = f"x='(iw-{width})/2 + (iw-{width})*{offset:.3f}':y='(ih-{height})/2'"
    filters = [f"scale={width}:{height}:force_original_aspect_ratio=increase", f"crop={width}:{height}:{crop_expr}"]

    if subtitle_srt is not None:
        style = CAPTION_PRESET_STYLES.get(caption_preset, CAPTION_PRESET_STYLES["bold"])
        escaped_srt = str(subtitle_srt).replace("\\", "/").replace(":", "\\:")
        filters.append(f"subtitles='{escaped_srt}':force_style='{style}'")

    cmd: List[str] = [
        settings.ffmpeg_path,
        "-y",
        "-ss",
        f"{start_sec:.2f}",
        "-i",
        str(input_video),
        "-t",
        f"{duration:.2f}",
        "-vf",
        ",".join(filters),
    ]

    if normalize_audio:
        cmd.extend(["-af", "loudnorm=I=-16:TP=-1.5:LRA=11"])

    cmd.extend(
        [
            "-c:v",
            "libx264",
            "-preset",
            settings.ffmpeg_preset,
            "-crf",
            "22",
            "-pix_fmt",
            "yuv420p",
            "-movflags",
            "+faststart",
            "-c:a",
            "aac",
            "-b:a",
            "160k",
            "-ar",
            "48000",
            str(output_mp4),
        ]
    )
    return cmd


def run_ffmpeg_command(cmd: List[str]) -> None:
    logger.info("Executing FFmpeg command: %s", " ".join(cmd))
    proc = subprocess.run(cmd, capture_output=True, text=True, check=False)
    if proc.returncode != 0:
        raise RuntimeError(f"FFmpeg failed ({proc.returncode}): {proc.stderr[-600:]}")
