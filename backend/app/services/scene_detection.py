"""Visual scene change detection using PySceneDetect and OpenCV."""

from __future__ import annotations

import logging
from pathlib import Path
from typing import Any, Dict, List

logger = logging.getLogger(__name__)


def extract_video_metadata(video_path: Path) -> Dict[str, Any]:
    """Read resolution, FPS, frame count, and duration using OpenCV."""
    import cv2

    cap = cv2.VideoCapture(str(video_path))
    if not cap.isOpened():
        raise ValueError(f"Could not open video file: {video_path}")
    try:
        fps = float(cap.get(cv2.CAP_PROP_FPS) or 30.0)
        frame_count = int(cap.get(cv2.CAP_PROP_FRAME_COUNT) or 0)
        width = int(cap.get(cv2.CAP_PROP_FRAME_WIDTH) or 0)
        height = int(cap.get(cv2.CAP_PROP_FRAME_HEIGHT) or 0)
        duration = round(frame_count / fps, 2) if fps > 0 else 0.0
        return {"width": width, "height": height, "fps": round(fps, 2), "duration_sec": duration}
    finally:
        cap.release()


def detect_scenes(
    video_path: Path,
    frames_output_dir: Path,
    threshold: float = 27.0,
    max_scenes: int = 30,
) -> List[Dict[str, Any]]:
    """Detect visual cuts with PySceneDetect ContentDetector and save candidate keyframes."""
    import cv2
    from scenedetect import ContentDetector, detect

    frames_output_dir.mkdir(parents=True, exist_ok=True)
    raw_scenes = detect(str(video_path), ContentDetector(threshold=threshold))

    cap = cv2.VideoCapture(str(video_path))
    results: List[Dict[str, Any]] = []
    try:
        for idx, (start_tc, end_tc) in enumerate(raw_scenes[:max_scenes]):
            start_sec = round(start_tc.get_seconds(), 2)
            end_sec = round(end_tc.get_seconds(), 2)
            duration_sec = round(max(0.0, end_sec - start_sec), 2)

            midpoint_sec = start_sec + duration_sec * 0.35
            cap.set(cv2.CAP_PROP_POS_MSEC, midpoint_sec * 1000.0)
            ok, frame = cap.read()
            frame_path_str = ""
            if ok:
                out_file = frames_output_dir / f"{video_path.stem}_scene_{idx:03d}.jpg"
                cv2.imwrite(str(out_file), frame, [int(cv2.IMWRITE_JPEG_QUALITY), 85])
                frame_path_str = str(out_file)

            results.append(
                {
                    "scene_index": idx,
                    "start_sec": start_sec,
                    "end_sec": end_sec,
                    "duration_sec": duration_sec,
                    "visual_note": f"Scene cut {idx + 1} ({duration_sec:.1f}s)",
                    "frame_path": frame_path_str,
                }
            )
    finally:
        cap.release()

    return results
