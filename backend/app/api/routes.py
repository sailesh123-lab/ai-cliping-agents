"""REST API endpoints for AI Clip Studio FastAPI backend."""

from __future__ import annotations

import asyncio
import json
import shutil
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Dict

from fastapi import APIRouter, Depends, File, Form, HTTPException, UploadFile
from sqlalchemy.orm import Session

from app.config import settings
from app.database.connection import get_db
from app.models.db_models import (
    Clip,
    Highlight,
    ProcessingJob,
    Project,
    PublishingHistory,
    Scene,
    Transcript,
    User,
    UserSettings,
    Video,
    VideoSource,
)
from app.models.schemas import (
    AnalyzeRequest,
    HighlightUpdate,
    ProjectCreate,
    PublishDraftRequest,
    RenderClipRequest,
    ResearchSourceCreate,
    SettingsUpdate,
    YouTubeSearchRequest,
)
from app.services.highlight_engine import analyze_with_ollama
from app.services.scene_detection import detect_scenes, extract_video_metadata
from app.services.security import resolve_safe_path, sanitize_filename, validate_video_extension
from app.services.transcription import build_srt, transcribe_audio_file
from app.services.video_editor import build_audio_extract_cmd, build_vertical_clip_cmd, run_ffmpeg_command
from app.services.youtube_service import search_youtube_videos
from app.workers.job_queue import job_queue

router = APIRouter()
DEFAULT_USER_ID = "local-creator"


def _ensure_default_user(db: Session) -> User:
    user = db.get(User, DEFAULT_USER_ID)
    if not user:
        user = User(id=DEFAULT_USER_ID, email="local@aiclipstudio.dev", display_name="Local Creator")
        db.add(user)
        db.add(UserSettings(user_id=DEFAULT_USER_ID))
        db.commit()
        db.refresh(user)
    return user


@router.get("/health")
def health_check() -> Dict[str, Any]:
    return {
        "status": "ok",
        "service": settings.app_name,
        "ffmpeg_available": shutil.which(settings.ffmpeg_path) is not None,
        "whisper_model": settings.whisper_model,
        "ollama_model": settings.ollama_model,
        "supabase_sync_enabled": settings.enable_supabase_sync,
    }


@router.get("/projects")
def list_projects(db: Session = Depends(get_db)):
    _ensure_default_user(db)
    rows = db.query(Project).order_by(Project.created_at.desc()).all()
    return [
        {"id": r.id, "name": r.name, "description": r.description, "status": r.status}
        for r in rows
    ]


@router.post("/projects")
def create_project(payload: ProjectCreate, db: Session = Depends(get_db)):
    user = _ensure_default_user(db)
    row = Project(user_id=user.id, name=payload.name, description=payload.description)
    db.add(row)
    db.commit()
    db.refresh(row)
    return {"id": row.id, "name": row.name, "description": row.description, "status": row.status}


@router.post("/research/search")
async def research_search(payload: YouTubeSearchRequest):
    try:
        items = await search_youtube_videos(payload.query, payload.max_results)
        return {"query": payload.query, "items": items}
    except RuntimeError as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc


@router.post("/research/sources")
def save_research_source(payload: ResearchSourceCreate, db: Session = Depends(get_db)):
    user = _ensure_default_user(db)
    row = VideoSource(user_id=user.id, **payload.model_dump())
    db.add(row)
    db.commit()
    db.refresh(row)
    return {"id": row.id, "youtube_url": row.youtube_url, "title": row.title}


@router.get("/research/sources")
def list_research_sources(db: Session = Depends(get_db)):
    rows = db.query(VideoSource).order_by(VideoSource.created_at.desc()).all()
    return [
        {
            "id": r.id,
            "youtube_url": r.youtube_url,
            "title": r.title,
            "channel_name": r.channel_name,
            "category": r.category,
            "duration_text": r.duration_text,
            "notes": r.notes,
        }
        for r in rows
    ]


@router.post("/videos/upload")
async def upload_local_video(
    file: UploadFile = File(...),
    authorized_source: bool = Form(False),
    project_id: str | None = Form(None),
    db: Session = Depends(get_db),
):
    if not authorized_source:
        raise HTTPException(
            status_code=400,
            detail="Please confirm you own or have permission to analyze this source video.",
        )
    user = _ensure_default_user(db)
    try:
        validate_video_extension(file.filename or "")
        safe_name = sanitize_filename(file.filename or "video.mp4")
        dest = resolve_safe_path(settings.storage_dir / "uploads", safe_name)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc

    with dest.open("wb") as buffer:
        shutil.copyfileobj(file.file, buffer)

    meta = {"width": 0, "height": 0, "fps": 30.0, "duration_sec": 0.0}
    try:
        meta = extract_video_metadata(dest)
    except Exception:
        pass

    video = Video(
        user_id=user.id,
        project_id=project_id,
        filename=safe_name,
        file_path=str(dest),
        mime_type=file.content_type or "video/mp4",
        file_size_bytes=dest.stat().st_size,
        duration_sec=meta["duration_sec"],
        width=meta["width"],
        height=meta["height"],
        fps=meta["fps"],
        authorized_source=True,
        status="uploaded",
    )
    db.add(video)
    db.commit()
    db.refresh(video)
    return {"id": video.id, "filename": video.filename, **meta}


@router.post("/analyze")
def start_analysis(payload: AnalyzeRequest, db: Session = Depends(get_db)):
    user = _ensure_default_user(db)
    video = db.get(Video, payload.video_id)
    if not video:
        raise HTTPException(status_code=404, detail="Video not found.")

    job_id = job_queue.enqueue(user.id, "analyze_video", video_id=video.id)

    def _pipeline(report) -> None:
        vpath = Path(video.file_path)
        audio_path = settings.storage_dir / "audio" / f"{vpath.stem}.wav"
        report(15, "Extracting 16 kHz mono audio with FFmpeg")
        run_ffmpeg_command(build_audio_extract_cmd(vpath, audio_path))

        report(40, f"Transcribing speech with Faster-Whisper ({payload.whisper_model})")
        tr_result = transcribe_audio_file(audio_path, model_size=payload.whisper_model)

        with SessionLocal_safe() as sdb:
            existing = sdb.query(Transcript).filter(Transcript.video_id == video.id).first()
            if existing:
                sdb.delete(existing)
                sdb.commit()
            sdb.add(
                Transcript(
                    user_id=user.id,
                    video_id=video.id,
                    language=tr_result["language"],
                    engine=tr_result["engine"],
                    full_text=tr_result["full_text"],
                    segments_json=json.dumps(tr_result["segments"]),
                )
            )
            sdb.commit()

        if payload.run_scene_detection:
            report(65, "Detecting visual scene transitions with PySceneDetect")
            frames_dir = settings.storage_dir / "frames" / video.id
            scenes = detect_scenes(vpath, frames_dir)
            with SessionLocal_safe() as sdb:
                sdb.query(Scene).filter(Scene.video_id == video.id).delete()
                for sc in scenes:
                    sdb.add(Scene(user_id=user.id, video_id=video.id, **sc))
                sdb.commit()

        if payload.run_ollama_analysis:
            report(85, "Ranking candidate highlights with Ollama (Qwen 2.5)")
            highlights = asyncio.run(
                analyze_with_ollama(tr_result["segments"], max_highlights=payload.max_highlights)
            )
            with SessionLocal_safe() as sdb:
                sdb.query(Highlight).filter(Highlight.video_id == video.id).delete()
                for hl in highlights:
                    sdb.add(
                        Highlight(
                            user_id=user.id,
                            video_id=video.id,
                            title=hl["title"],
                            rationale=hl["rationale"],
                            start_sec=hl["start_sec"],
                            end_sec=hl["end_sec"],
                            duration_sec=hl["duration_sec"],
                            score=hl["score"],
                            sub_scores_json=json.dumps(hl["sub_scores"]),
                            transcript_excerpt=hl["transcript_excerpt"],
                        )
                    )
                sdb.commit()

    from app.database.connection import SessionLocal as SessionLocal_safe

    job_queue.run_in_background(job_id, _pipeline)
    return {"job_id": job_id, "status": "queued"}


@router.patch("/highlights/{highlight_id}")
def update_highlight(highlight_id: str, payload: HighlightUpdate, db: Session = Depends(get_db)):
    hl = db.get(Highlight, highlight_id)
    if not hl:
        raise HTTPException(status_code=404, detail="Highlight not found.")
    if payload.start_sec is not None:
        hl.start_sec = payload.start_sec
    if payload.end_sec is not None:
        hl.end_sec = payload.end_sec
    if payload.status is not None:
        hl.status = payload.status
    if payload.title is not None:
        hl.title = payload.title
    hl.duration_sec = round(max(1.0, hl.end_sec - hl.start_sec), 2)
    db.commit()
    return {"id": hl.id, "start_sec": hl.start_sec, "end_sec": hl.end_sec, "status": hl.status}


@router.post("/clips/render")
def render_clip(payload: RenderClipRequest, db: Session = Depends(get_db)):
    user = _ensure_default_user(db)
    clip = db.get(Clip, payload.clip_id)
    if not clip or not clip.video_id:
        raise HTTPException(status_code=404, detail="Clip or source video not found.")
    video = db.get(Video, clip.video_id)
    if not video:
        raise HTTPException(status_code=404, detail="Source video missing.")

    subtitles = json.loads(clip.subtitles_json or "[]")
    srt_path = settings.storage_dir / "subtitles" / f"{clip.id}.srt"
    srt_path.write_text(build_srt(subtitles), encoding="utf-8")

    output_mp4 = settings.storage_dir / "exports" / f"{clip.id}_9x16.mp4"
    cmd = build_vertical_clip_cmd(
        input_video=Path(video.file_path),
        output_mp4=output_mp4,
        start_sec=clip.start_sec,
        end_sec=clip.end_sec,
        subtitle_srt=srt_path if subtitles else None,
        caption_preset=payload.caption_preset,
        crop_offset_x=payload.crop_offset_x,
        normalize_audio=payload.normalize_audio,
    )
    job_id = job_queue.enqueue(user.id, "render_clip", video_id=video.id, clip_id=clip.id)

    def _task(report) -> None:
        report(30, "Rendering 1080x1920 vertical clip with FFmpeg")
        run_ffmpeg_command(cmd)
        from app.database.connection import SessionLocal

        with SessionLocal() as sdb:
            row = sdb.get(Clip, clip.id)
            if row:
                row.output_path = str(output_mp4)
                row.status = "exported"
                sdb.commit()

    job_queue.run_in_background(job_id, _task)
    return {"job_id": job_id, "output_path": str(output_mp4), "ffmpeg_command": " ".join(cmd)}


@router.get("/jobs")
def list_jobs(db: Session = Depends(get_db)):
    rows = db.query(ProcessingJob).order_by(ProcessingJob.created_at.desc()).limit(50).all()
    return [
        {
            "id": r.id,
            "job_type": r.job_type,
            "status": r.status,
            "progress": r.progress,
            "step_message": r.step_message,
            "error_message": r.error_message,
        }
        for r in rows
    ]


@router.post("/jobs/{job_id}/cancel")
def cancel_job(job_id: str):
    job_queue.cancel(job_id)
    return {"id": job_id, "status": "cancelled"}


@router.post("/youtube/publish-draft")
def create_publish_draft(payload: PublishDraftRequest, db: Session = Depends(get_db)):
    if not payload.explicit_user_approval:
        raise HTTPException(status_code=400, detail="Explicit user approval is required.")
    user = _ensure_default_user(db)
    entry = PublishingHistory(
        user_id=user.id,
        clip_id=payload.clip_id,
        final_title=payload.final_title,
        final_description=payload.final_description,
        privacy_status=payload.privacy_status,
        approved_by_user_at=datetime.now(timezone.utc),
        status="approved",
    )
    db.add(entry)
    db.commit()
    db.refresh(entry)
    return {"id": entry.id, "status": entry.status}


@router.put("/settings")
def update_settings(payload: SettingsUpdate, db: Session = Depends(get_db)):
    user = _ensure_default_user(db)
    row = db.query(UserSettings).filter(UserSettings.user_id == user.id).first()
    if not row:
        row = UserSettings(user_id=user.id)
        db.add(row)
    for key, val in payload.model_dump().items():
        setattr(row, key, val)
    db.commit()
    return payload.model_dump()
