#!/usr/bin/env python3
"""
Standalone Local Windows / Linux Worker for AI Clip Studio (Free Beta Companion).

Use this when Render Free Tier cannot run Faster-Whisper / OpenCV / heavy FFmpeg renders.
Connects to your Supabase Postgres + Storage queue (`ai_clip_projects` with status='queued'),
runs full-video analysis via worker/analyze_video.py, renders validated 9:16 MP4 clips with FFmpeg,
uploads clips to the private `ai-clips` Supabase Storage bucket, and updates job status cleanly.

Required env vars:
  SUPABASE_URL=https://your-project.supabase.co
  SUPABASE_SERVICE_ROLE_KEY=your-service-role-key
Optional env vars:
  SUPABASE_STORAGE_BUCKET=ai-clips
  WHISPER_MODEL=small
  POLL_INTERVAL_SEC=10
  FFMPEG_BIN=ffmpeg
"""
import json
import os
import subprocess
import sys
import tempfile
import time
from pathlib import Path
from typing import Any, Dict, List


def env(name: str, default: str = "") -> str:
    return (os.environ.get(name) or default).strip()


def run_ffmpeg_vertical_clip(src: str, dst: str, start_sec: float, end_sec: float, ffmpeg_bin: str) -> None:
    dur = max(1.0, end_sec - start_sec)
    vf = (
        "[0:v]split=2[bg][fg];"
        "[bg]scale=270:480:force_original_aspect_ratio=increase,crop=270:480,boxblur=8:2,scale=1080:1920[bgblur];"
        "[fg]scale=1080:1920:force_original_aspect_ratio=decrease[fgfit];"
        "[bgblur][fgfit]overlay=(W-w)/2:(H-h)/2,setsar=1"
    )
    cmd = [
        ffmpeg_bin, "-y",
        "-ss", f"{start_sec:.2f}",
        "-i", src,
        "-t", f"{dur:.2f}",
        "-filter_complex", vf,
        "-c:v", "libx264", "-preset", "veryfast", "-crf", "23",
        "-pix_fmt", "yuv420p", "-movflags", "+faststart",
        "-c:a", "aac", "-b:a", "160k", "-shortest",
        dst,
    ]
    subprocess.run(cmd, check=True, stdout=subprocess.DEVNULL, stderr=subprocess.PIPE, timeout=240)
    if not os.path.exists(dst) or os.path.getsize(dst) < 1024:
        raise RuntimeError("Rendered MP4 is empty or missing.")


def pick_windows_from_segments(segments: List[Dict[str, Any]], max_clips: int = 4) -> List[Dict[str, Any]]:
    if not segments:
        return []
    candidates = []
    for i, seg in enumerate(segments):
        s = float(seg["start"])
        j = i
        while j + 1 < len(segments) and float(segments[j]["end"]) - s < 35.0:
            if float(segments[j + 1]["end"]) - s > 60.0:
                break
            j += 1
        e = float(segments[j]["end"])
        if e - s < 15.0:
            continue
        text = " ".join(x["text"] for x in segments[i : j + 1]).strip()
        hook = text.split(".")[0][:120].strip() or text[:120]
        score = min(94, max(55, 68 + (8 if "?" in text[:100] else 0) + (6 if "!" in text else 0)))
        candidates.append({"start": round(s, 1), "end": round(e, 1), "text": text, "hook": hook, "score": score})

    candidates.sort(key=lambda c: c["score"], reverse=True)
    chosen: List[Dict[str, Any]] = []
    for c in candidates:
        overlaps = any(
            min(x["end"], c["end"]) - max(x["start"], c["start"]) > 0.35 * min(x["end"] - x["start"], c["end"] - c["start"])
            for x in chosen
        )
        if not overlaps:
            chosen.append(c)
        if len(chosen) >= max_clips:
            break
    return chosen


def main() -> int:
    sb_url = env("SUPABASE_URL")
    sb_key = env("SUPABASE_SERVICE_ROLE_KEY")
    bucket = env("SUPABASE_STORAGE_BUCKET", "ai-clips")
    poll_sec = max(3, int(env("POLL_INTERVAL_SEC", "10")))
    ffmpeg_bin = env("FFMPEG_BIN", "ffmpeg")

    if not sb_url or not sb_key:
        print("Set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY before starting worker/local_worker.py")
        return 1

    from supabase import create_client

    sb = create_client(sb_url, sb_key)
    analyzer = str(Path(__file__).resolve().parent / "analyze_video.py")
    print(f"[local_worker] Polling Supabase queue ({bucket}) every {poll_sec}s…")

    while True:
        try:
            resp = sb.table("ai_clip_projects").select("*").eq("status", "queued").order("created_at").limit(1).execute()
            rows = resp.data or []
            if not rows:
                time.sleep(poll_sec)
                continue

            job = rows[0]
            job_id = job["external_job_id"]
            owner_id = job["owner_id"]
            user_key = job.get("user_key") or "guest"
            source_path = job.get("source_storage_path")
            if not source_path:
                sb.table("ai_clip_projects").update({
                    "status": "failed",
                    "error_message": "No source_storage_path attached for local worker processing.",
                }).eq("external_job_id", job_id).execute()
                continue

            sb.table("ai_clip_projects").update({
                "status": "transcribing",
                "progress": 25,
                "stage_message": "Local worker downloading & transcribing full video…",
            }).eq("external_job_id", job_id).execute()

            with tempfile.TemporaryDirectory(prefix="aiclip_worker_") as tmp:
                local_src = os.path.join(tmp, "source.mp4")
                data = sb.storage.from_(bucket).download(source_path)
                with open(local_src, "wb") as f:
                    f.write(data)

                proc = subprocess.run(
                    [sys.executable, analyzer, "--input", local_src, "--language", job.get("language") or "auto"],
                    capture_output=True, text=True, check=True, timeout=1800,
                )
                analysis = json.loads(proc.stdout)
                segments = analysis.get("segments") or []
                windows = pick_windows_from_segments(segments, max_clips=4)

                sb.table("ai_clip_projects").update({
                    "status": "rendering_clips",
                    "progress": 75,
                    "transcript_source": "faster_whisper",
                    "transcript_json": segments,
                    "stage_message": f"Rendering {len(windows)} vertical 9:16 clips…",
                }).eq("external_job_id", job_id).execute()

                for idx, w in enumerate(windows):
                    out_mp4 = os.path.join(tmp, f"clip_{idx + 1}.mp4")
                    run_ffmpeg_vertical_clip(local_src, out_mp4, w["start"], w["end"], ffmpeg_bin)
                    clip_id = f"{job_id}_c{idx + 1}"
                    dest = f"{user_key}/{job_id}/{clip_id}.mp4"
                    with open(out_mp4, "rb") as f:
                        sb.storage.from_(bucket).upload(dest, f.read(), {"content-type": "video/mp4", "upsert": "true"})

                    moment_id = f"{job_id}_m{idx + 1}"
                    sb.table("ai_clip_moments").upsert({
                        "external_moment_id": moment_id,
                        "external_job_id": job_id,
                        "owner_id": owner_id,
                        "user_key": user_key,
                        "title": f"Clip #{idx + 1} ({round(w['end'] - w['start'])}s)",
                        "hook": w["hook"],
                        "start_sec": w["start"],
                        "end_sec": w["end"],
                        "duration_sec": round(w["end"] - w["start"], 1),
                        "engagement_score": w["score"],
                        "reason": "Selected from full-video Faster-Whisper transcript.",
                    }, on_conflict="external_moment_id").execute()

                    sb.table("ai_generated_clips").upsert({
                        "external_clip_id": clip_id,
                        "external_moment_id": moment_id,
                        "external_job_id": job_id,
                        "owner_id": owner_id,
                        "user_key": user_key,
                        "title": f"Clip #{idx + 1}",
                        "start_sec": w["start"],
                        "end_sec": w["end"],
                        "duration_sec": round(w["end"] - w["start"], 1),
                        "width": 1080,
                        "height": 1920,
                        "file_size_bytes": os.path.getsize(out_mp4),
                        "storage_path": dest,
                        "validated": True,
                        "status": "completed",
                    }, on_conflict="external_clip_id").execute()

                sb.table("ai_clip_projects").update({
                    "status": "completed",
                    "progress": 100,
                    "stage_message": f"Ready! Rendered {len(windows)} validated 9:16 MP4 clips.",
                }).eq("external_job_id", job_id).execute()
                print(f"[local_worker] Completed {job_id} ({len(windows)} clips)")
        except KeyboardInterrupt:
            print("[local_worker] Stopped.")
            return 0
        except Exception as exc:
            print(f"[local_worker] Error: {exc}", file=sys.stderr)
            time.sleep(poll_sec)


if __name__ == "__main__":
    sys.exit(main())
