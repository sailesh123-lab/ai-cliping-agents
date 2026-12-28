"""Unit tests for AI Clip Studio Python services."""

from pathlib import Path

import pytest

from app.services.highlight_engine import (
    build_candidate_windows,
    compute_weighted_score,
    generate_shorts_metadata_template,
    rank_window_heuristics,
)
from app.services.security import (
    is_valid_youtube_url,
    resolve_safe_path,
    sanitize_filename,
    validate_video_extension,
)
from app.services.transcription import build_srt, format_srt_timestamp
from app.services.video_editor import build_audio_extract_cmd, build_vertical_clip_cmd


def test_youtube_url_validation():
    assert is_valid_youtube_url("https://www.youtube.com/watch?v=dQw4w9WgXcQ")
    assert is_valid_youtube_url("https://youtu.be/dQw4w9WgXcQ")
    assert not is_valid_youtube_url("https://example.com/watch?v=123")
    assert not is_valid_youtube_url("javascript:alert(1)")


def test_safe_filename_and_extension():
    assert sanitize_filename("../../evil clip?.mp4") == "evil_clip_.mp4"
    assert validate_video_extension("demo.MP4") == ".mp4"
    assert validate_video_extension("demo.webm") == ".webm"
    with pytest.raises(ValueError):
        validate_video_extension("malware.exe")


def test_path_traversal_blocked(tmp_path: Path):
    safe = resolve_safe_path(tmp_path, "sample.mp4")
    assert safe.parent == tmp_path.resolve()
    with pytest.raises(ValueError):
        resolve_safe_path(tmp_path, "../outside.mp4")


def test_srt_formatting():
    assert format_srt_timestamp(65.25) == "00:01:05,250"
    srt = build_srt([{"start": 0.0, "end": 3.5, "text": "Opening hook line."}])
    assert "00:00:00,000 --> 00:00:03,500" in srt
    assert "Opening hook line." in srt


def test_highlight_window_and_scoring():
    segments = [
        {"start": 0.0, "end": 12.0, "text": "Why do 80% of edits lose attention in the first 3 seconds?"},
        {"start": 12.0, "end": 28.0, "text": "Because the speaker spends twenty seconds warming up before delivering the insight."},
    ]
    windows = build_candidate_windows(segments, min_duration=15.0)
    assert len(windows) >= 1
    ranked = rank_window_heuristics(windows[0], 0)
    assert 0 <= ranked["score"] <= 100
    assert compute_weighted_score({"hook": 100, "clarity": 100, "completeness": 100, "info_value": 100, "emotion": 100, "audio_visual": 100, "ending": 100}) == 100


def test_shorts_metadata_template():
    meta = generate_shorts_metadata_template("Fast Hook Strategy", "Start directly with the main question.")
    assert meta["shorts_title"] == "Fast Hook Strategy"
    assert "#Shorts" in meta["hashtags"]


def test_ffmpeg_command_builders(tmp_path: Path):
    audio_cmd = build_audio_extract_cmd(tmp_path / "in.mp4", tmp_path / "out.wav")
    assert "-acodec" in audio_cmd and "pcm_s16le" in audio_cmd

    clip_cmd = build_vertical_clip_cmd(
        input_video=tmp_path / "in.mp4",
        output_mp4=tmp_path / "short.mp4",
        start_sec=5.0,
        end_sec=35.0,
        subtitle_srt=tmp_path / "captions.srt",
        caption_preset="highlighted",
        crop_offset_x=0.1,
        normalize_audio=True,
    )
    joined = " ".join(clip_cmd)
    assert "1080" in joined and "1920" in joined
    assert "loudnorm" in joined
    assert "libx264" in joined
