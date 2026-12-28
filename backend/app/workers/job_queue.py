"""SQLite-backed background processing queue optimized for 1 large video at a time."""

from __future__ import annotations

import logging
import threading
from datetime import datetime, timezone
from pathlib import Path
from typing import Callable

from app.database.connection import SessionLocal
from app.models.db_models import ProcessingJob

logger = logging.getLogger(__name__)


class JobQueueWorker:
    def __init__(self) -> None:
        self._cancel_flags: set[str] = set()
        self._lock = threading.Lock()

    def enqueue(self, user_id: str, job_type: str, video_id: str | None = None, clip_id: str | None = None) -> str:
        with SessionLocal() as db:
            job = ProcessingJob(
                user_id=user_id,
                video_id=video_id,
                clip_id=clip_id,
                job_type=job_type,
                status="queued",
                progress=0,
                step_message="Waiting in local processing queue",
            )
            db.add(job)
            db.commit()
            db.refresh(job)
            return job.id

    def update(self, job_id: str, *, status: str | None = None, progress: int | None = None, step_message: str | None = None, error_message: str | None = None) -> None:
        with SessionLocal() as db:
            job = db.get(ProcessingJob, job_id)
            if not job:
                return
            if status is not None:
                job.status = status
            if progress is not None:
                job.progress = max(0, min(100, progress))
            if step_message is not None:
                job.step_message = step_message
            if error_message is not None:
                job.error_message = error_message
            job.updated_at = datetime.now(timezone.utc)
            db.commit()

    def cancel(self, job_id: str) -> bool:
        with self._lock:
            self._cancel_flags.add(job_id)
        self.update(job_id, status="cancelled", step_message="Cancelled by user")
        return True

    def is_cancelled(self, job_id: str) -> bool:
        with self._lock:
            return job_id in self._cancel_flags

    def run_in_background(self, job_id: str, task: Callable[[Callable[[int, str], None]], None]) -> None:
        def _runner() -> None:
            def report(pct: int, message: str) -> None:
                if self.is_cancelled(job_id):
                    raise InterruptedError("Job cancelled by user")
                self.update(job_id, status="running", progress=pct, step_message=message)

            try:
                report(5, "Starting task")
                task(report)
                if not self.is_cancelled(job_id):
                    self.update(job_id, status="completed", progress=100, step_message="Completed")
            except InterruptedError:
                logger.info("Job %s cancelled cleanly.", job_id)
            except Exception as exc:
                logger.exception("Job %s failed", job_id)
                self.update(job_id, status="failed", step_message="Failed", error_message=str(exc))

        thread = threading.Thread(target=_runner, daemon=True, name=f"job-{job_id[:8]}")
        thread.start()


job_queue = JobQueueWorker()
