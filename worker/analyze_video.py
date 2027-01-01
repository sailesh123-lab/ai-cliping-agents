#!/usr/bin/env python3
"""
Optional Faster-Whisper + PySceneDetect worker script for AI Clip Studio.
Called by Node.js backend only when PYTHON_WORKER_ENABLED=1.
Outputs structured JSON with timestamped transcript segments and scene boundaries.
"""
import argparse
import json
import sys


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--input", required=True, help="Path to authorized local video file")
    parser.add_argument("--language", default="auto", help="Language code or auto")
    parser.add_argument("--model", default="base", help="Faster-Whisper model size (tiny/base/small)")
    args = parser.parse_args()

    segments_out = []
    scenes_out = []

    try:
        from faster_whisper import WhisperModel

        lang = None if args.language in ("auto", "hinglish", "") else (
            "hi" if args.language == "hindi" else "en" if args.language == "english" else args.language
        )
        # int8 CPU-optimized for low-RAM containers (Render Starter/Standard)
        whisper = WhisperModel(args.model, device="cpu", compute_type="int8")
        segments, _info = whisper.transcribe(args.input, language=lang, vad_filter=True)
        for seg in segments:
            text = (seg.text or "").strip()
            if text:
                segments_out.append({
                    "start": round(float(seg.start), 2),
                    "end": round(float(seg.end), 2),
                    "text": text,
                })
    except Exception as exc:
        print(json.dumps({"error": f"faster-whisper failed: {exc}", "segments": [], "scenes": []}))
        return 1

    try:
        from scenedetect import detect, ContentDetector

        scene_list = detect(args.input, ContentDetector(threshold=27.0))
        scenes_out.append({"timeSec": 0.0})
        for start_time, _end_time in scene_list:
            t = round(float(start_time.get_seconds()), 2)
            if t > 1.0:
                scenes_out.append({"timeSec": t})
    except Exception:
        # Scene detection is optional; transcript remains usable
        pass

    print(json.dumps({"segments": segments_out, "scenes": scenes_out}))
    return 0


if __name__ == "__main__":
    sys.exit(main())
