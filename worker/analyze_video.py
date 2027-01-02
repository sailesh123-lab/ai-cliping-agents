#!/usr/bin/env python3
"""
Full-video open-source multimodal worker for AI Clip Studio.
Uses Faster-Whisper (CPU int8, word timestamps, Hindi/English/Nepali, Silero VAD),
PySceneDetect, OpenCV (safe face-center hint), and librosa (audio energy metrics).
Invoked by Node.js backend when PYTHON_WORKER_ENABLED=1 or by worker/local_worker.py.
"""
import argparse
import json
import os
import sys
from typing import Any, Dict, List, Optional


def map_language(raw: str) -> Optional[str]:
    l = (raw or "auto").strip().lower()
    if l in ("hindi", "hi"):
        return "hi"
    if l in ("english", "en"):
        return "en"
    if l in ("nepali", "ne"):
        return "ne"
    return None  # auto / hinglish


def detect_face_center(video_path: str) -> Dict[str, Any]:
    """Optional OpenCV Haar face sampling so vertical framing never crops the speaker."""
    try:
        import cv2
        import numpy as np

        cap = cv2.VideoCapture(video_path)
        if not cap.isOpened():
            return {}
        total_frames = int(cap.get(cv2.CAP_PROP_FRAME_COUNT) or 0)
        if total_frames <= 0:
            cap.release()
            return {}

        cascade_path = cv2.data.haarcascades + "haarcascade_frontalface_default.xml"
        detector = cv2.CascadeClassifier(cascade_path)
        ratios: List[float] = []
        samples = 8
        for i in range(samples):
            idx = int((total_frames * (i + 0.5)) / samples)
            cap.set(cv2.CAP_PROP_POS_FRAMES, idx)
            ok, frame = cap.read()
            if not ok or frame is None:
                continue
            gray = cv2.cvtColor(frame, cv2.COLOR_BGR2GRAY)
            h, w = gray.shape[:2]
            if w <= 0 or h <= 0:
                continue
            faces = detector.detectMultiScale(gray, scaleFactor=1.1, minNeighbors=5, minSize=(48, 48))
            if len(faces) > 0:
                # Choose largest face (primary speaker)
                x, _y, fw, _fh = max(faces, key=lambda f: f[2] * f[3])
                ratios.append(float(x + fw / 2.0) / float(w))
        cap.release()
        if ratios:
            return {
                "face_center_x_ratio": round(float(np.median(ratios)), 3),
                "face_confidence": round(min(1.0, len(ratios) / float(samples)), 2),
            }
    except Exception:
        pass
    return {}


def analyze_audio_energy(video_path: str) -> Dict[str, Any]:
    """Optional librosa RMS energy & silence metrics."""
    try:
        import librosa
        import numpy as np

        y, sr = librosa.load(video_path, sr=16000, mono=True, duration=600)
        if y is None or len(y) == 0:
            return {}
        rms = librosa.feature.rms(y=y)[0]
        mean_rms = float(np.mean(rms))
        peak_rms = float(np.max(rms))
        return {
            "audio_mean_rms": round(mean_rms, 5),
            "audio_peak_rms": round(peak_rms, 5),
            "sample_rate": int(sr),
        }
    except Exception:
        return {}


def main() -> int:
    parser = argparse.ArgumentParser(description="AI Clip Studio open-source video analyzer")
    parser.add_argument("--input", required=True, help="Path to authorized local video file")
    parser.add_argument("--language", default="auto", help="auto|english|hindi|hinglish|nepali")
    parser.add_argument("--model", default=os.environ.get("WHISPER_MODEL", "small"), help="tiny|base|small|medium")
    args = parser.parse_args()

    if not os.path.exists(args.input):
        print(json.dumps({"error": "Input video file does not exist.", "segments": [], "scenes": []}))
        return 1

    segments_out: List[Dict[str, Any]] = []
    scenes_out: List[Dict[str, Any]] = []

    try:
        from faster_whisper import WhisperModel

        lang = map_language(args.language)
        # CPU int8 with Silero VAD filter for reliable full-video speech detection
        whisper = WhisperModel(args.model, device="cpu", compute_type="int8")
        segments, info = whisper.transcribe(
            args.input,
            language=lang,
            vad_filter=True,
            vad_parameters={"min_silence_duration_ms": 500},
            word_timestamps=True,
        )
        for seg in segments:
            text = (seg.text or "").strip()
            if not text:
                continue
            words_out = []
            if getattr(seg, "words", None):
                for w in seg.words:
                    wt = (w.word or "").strip()
                    if wt:
                        words_out.append({
                            "word": wt,
                            "start": round(float(w.start), 2),
                            "end": round(float(w.end), 2),
                        })
            entry: Dict[str, Any] = {
                "start": round(float(seg.start), 2),
                "end": round(float(seg.end), 2),
                "text": text,
            }
            if words_out:
                entry["words"] = words_out
            segments_out.append(entry)
        detected_language = getattr(info, "language", lang or "auto")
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
        pass

    result: Dict[str, Any] = {
        "language": detected_language,
        "model": args.model,
        "segments": segments_out,
        "scenes": scenes_out,
    }
    result.update(detect_face_center(args.input))
    result.update(analyze_audio_energy(args.input))
    print(json.dumps(result, ensure_ascii=False))
    return 0


if __name__ == "__main__":
    sys.exit(main())
