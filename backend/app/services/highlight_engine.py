"""AI highlight ranking engine using Ollama (Qwen 2.5) and Sentence Transformers.

Note: Highlight scores (0-100) represent editorial quality signals (hook clarity,
story completeness, information value, ending quality). They do NOT predict virality.
"""

from __future__ import annotations

import json
import logging
from typing import Any, Dict, List

import httpx

from app.config import settings

logger = logging.getLogger(__name__)

WEIGHTS: Dict[str, float] = {
    "hook": 0.22,
    "clarity": 0.16,
    "completeness": 0.16,
    "info_value": 0.14,
    "emotion": 0.10,
    "audio_visual": 0.10,
    "ending": 0.12,
}


def compute_weighted_score(sub_scores: Dict[str, int]) -> int:
    total = 0.0
    for key, weight in WEIGHTS.items():
        val = max(0, min(100, int(sub_scores.get(key, 65))))
        total += val * weight
    return int(round(total))


def build_candidate_windows(
    segments: List[Dict[str, Any]],
    min_duration: float = 20.0,
    max_duration: float = 65.0,
) -> List[Dict[str, Any]]:
    """Group transcript segments into complete-sentence clip windows."""
    windows: List[Dict[str, Any]] = []
    if not segments:
        return windows

    i = 0
    while i < len(segments):
        start_sec = float(segments[i]["start"])
        texts: List[str] = []
        end_sec = float(segments[i]["end"])
        j = i
        while j < len(segments):
            txt = str(segments[j]["text"]).strip()
            texts.append(txt)
            end_sec = float(segments[j]["end"])
            dur = end_sec - start_sec
            ends_cleanly = txt.endswith((".", "!", "?"))
            if dur >= min_duration and ends_cleanly:
                break
            if dur >= max_duration:
                break
            j += 1

        duration = round(max(1.0, end_sec - start_sec), 2)
        if duration >= 12.0 or i == 0:
            windows.append(
                {
                    "start_sec": round(start_sec, 2),
                    "end_sec": round(end_sec, 2),
                    "duration_sec": duration,
                    "transcript_excerpt": " ".join(texts).strip(),
                }
            )
        i = max(j + 1, i + 1)
    return windows


def rank_window_heuristics(window: Dict[str, Any], index: int) -> Dict[str, Any]:
    """Deterministic fallback editorial rubric when Ollama is offline."""
    text = window["transcript_excerpt"]
    words = text.split()
    has_question = "?" in text[:140]
    ends_sentence = text.endswith((".", "!", "?"))
    has_numbers = any(ch.isdigit() for ch in text)

    sub_scores = {
        "hook": 82 if has_question else 71,
        "clarity": 78 if 35 <= len(words) <= 170 else 66,
        "completeness": 84 if ends_sentence else 54,
        "info_value": 80 if has_numbers else 70,
        "emotion": 72,
        "audio_visual": 74,
        "ending": 82 if ends_sentence else 52,
    }
    score = compute_weighted_score(sub_scores)
    first_line = text.split(".")[0][:64].strip() or f"Highlight {index + 1}"
    return {
        **window,
        "title": first_line,
        "rationale": "Selected for complete thought structure and clear opening statement.",
        "score": score,
        "sub_scores": sub_scores,
    }


async def analyze_with_ollama(
    segments: List[Dict[str, Any]],
    max_highlights: int = 6,
    model: str | None = None,
) -> List[Dict[str, Any]]:
    """Ask local Ollama (Qwen 2.5) to identify context-complete highlights."""
    windows = build_candidate_windows(segments)
    if not windows:
        return []

    chosen_model = model or settings.ollama_model
    compact = "\n".join(
        f"[{w['start_sec']:.1f}s - {w['end_sec']:.1f}s] {w['transcript_excerpt']}"
        for w in windows[:12]
    )
    prompt = (
        "You are an editorial video producer. Select up to "
        f"{max_highlights} standalone short-form clip moments from the transcript windows below. "
        "Avoid incomplete sentences or clips missing context. "
        "Respond strictly as JSON with key 'highlights' containing objects with: "
        "title, start_sec, end_sec, rationale, transcript_excerpt, and sub_scores "
        "(keys: hook, clarity, completeness, info_value, emotion, audio_visual, ending; ints 0-100).\n\n"
        f"{compact}"
    )

    try:
        async with httpx.AsyncClient(timeout=90.0) as client:
            resp = await client.post(
                f"{settings.ollama_base_url.rstrip('/')}/api/generate",
                json={"model": chosen_model, "prompt": prompt, "format": "json", "stream": False},
            )
            resp.raise_for_status()
            payload = json.loads(resp.json().get("response", "{}"))
            raw_list = payload.get("highlights", [])
            scored: List[Dict[str, Any]] = []
            for item in raw_list[:max_highlights]:
                sub = item.get("sub_scores", {})
                start_sec = float(item.get("start_sec", 0.0))
                end_sec = float(item.get("end_sec", start_sec + 25.0))
                scored.append(
                    {
                        "title": str(item.get("title", "Selected Moment"))[:220],
                        "start_sec": round(start_sec, 2),
                        "end_sec": round(end_sec, 2),
                        "duration_sec": round(max(1.0, end_sec - start_sec), 2),
                        "rationale": str(item.get("rationale", "")),
                        "score": compute_weighted_score(sub),
                        "sub_scores": sub,
                        "transcript_excerpt": str(item.get("transcript_excerpt", "")),
                    }
                )
            if scored:
                return sorted(scored, key=lambda x: x["score"], reverse=True)
    except Exception as exc:
        logger.warning("Ollama unavailable (%s); using deterministic rubric fallback.", exc)

    fallback = [rank_window_heuristics(w, idx) for idx, w in enumerate(windows[:max_highlights])]
    return sorted(fallback, key=lambda x: x["score"], reverse=True)


def generate_shorts_metadata_template(title: str, excerpt: str) -> Dict[str, Any]:
    """Generate clean editable metadata for YouTube Shorts."""
    clean_title = title.strip()[:95]
    return {
        "shorts_title": clean_title,
        "description": f"{excerpt[:260].strip()}\n\nEdited with AI Clip Studio.",
        "hashtags": ["#Shorts", "#CreatorTips", "#VideoEditing"],
        "thumbnail_text": " ".join(clean_title.split()[:4]).upper(),
        "category": "Education",
        "suggested_audience": "Creators, learners, and podcast listeners",
    }
