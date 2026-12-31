from __future__ import annotations

import asyncio
import re
import shutil
import time
import uuid
from dataclasses import dataclass, field
from pathlib import Path

from app.config import settings
from app.schemas import (
    AudioBitrate,
    AudioFormat,
    EngineType,
    FilenameStyle,
    JobStatus,
    MediaMode,
)
from app.services.direct_service import download_direct
from app.services.gallery_service import download_gallery
from app.services.ytdlp_service import download_media
from app.utils.sanitize import sanitize_filename

_JOB_ID_RE = re.compile(r"^[0-9a-f]{32}$")


@dataclass
class JobRecord:
    job_id: str
    url: str
    engine: EngineType
    mode: MediaMode
    format_id: str | None
    audio_format: AudioFormat | None
    job_dir: Path
    audio_bitrate: AudioBitrate = "128"
    filename_style: FilenameStyle = "pretty"
    status: JobStatus = "inspecting"
    progress: float = 0.0
    speed: str | None = None
    filename: str | None = None
    file_path: Path | None = None
    filesize: int | None = None
    error: str | None = None
    created_at: float = field(default_factory=time.monotonic)
    updated_at: float = field(default_factory=time.monotonic)
    completed_at: float | None = None
    downloaded_at: float | None = None
    task: asyncio.Task[None] | None = None


class JobManager:
    """In-memory download job state store with isolated temp folders and TTL auto-cleanup."""

    def __init__(
        self,
        *,
        base_dir: Path | None = None,
        ttl_sec: int | None = None,
        max_file_mb: int | None = None,
        cleanup_interval_sec: int | None = None,
    ) -> None:
        self.base_dir = base_dir or settings.temp_dir
        self.ttl_sec = ttl_sec or settings.job_ttl_sec
        self.max_file_mb = max_file_mb or settings.max_file_mb
        self.cleanup_interval_sec = cleanup_interval_sec or settings.cleanup_interval_sec
        self._jobs: dict[str, JobRecord] = {}
        self._cleanup_task: asyncio.Task[None] | None = None

    async def startup(self) -> None:
        self.base_dir.mkdir(parents=True, exist_ok=True)
        self._sweep_orphaned_dirs(force=True)
        if self._cleanup_task is None or self._cleanup_task.done():
            self._cleanup_task = asyncio.create_task(self._cleanup_loop(), name="job-ttl-cleanup")

    async def shutdown(self) -> None:
        if self._cleanup_task is not None:
            self._cleanup_task.cancel()
            try:
                await self._cleanup_task
            except asyncio.CancelledError:
                pass
            self._cleanup_task = None

        active_tasks = [
            job.task
            for job in self._jobs.values()
            if job.task is not None and not job.task.done()
        ]
        for task in active_tasks:
            task.cancel()
        if active_tasks:
            await asyncio.gather(*active_tasks, return_exceptions=True)

        for job_id in list(self._jobs.keys()):
            self.cleanup_job_files(job_id)
        self._jobs.clear()

    def create_job(
        self,
        *,
        url: str,
        engine: EngineType,
        mode: MediaMode,
        format_id: str | None = None,
        audio_format: AudioFormat | None = "best",
        audio_bitrate: AudioBitrate = "128",
        filename_style: FilenameStyle = "pretty",
    ) -> JobRecord:
        self.base_dir.mkdir(parents=True, exist_ok=True)
        job_id = uuid.uuid4().hex
        job_dir = self.base_dir / job_id
        job_dir.mkdir(parents=True, exist_ok=True)

        record = JobRecord(
            job_id=job_id,
            url=url,
            engine=engine,
            mode=mode,
            format_id=format_id,
            audio_format=audio_format,
            job_dir=job_dir,
            audio_bitrate=audio_bitrate,
            filename_style=filename_style,
            status="inspecting",
        )
        self._jobs[job_id] = record
        record.task = asyncio.create_task(self._run_job(record), name=f"download-job-{job_id}")
        return record

    def get_job(self, job_id: str) -> JobRecord | None:
        if not _JOB_ID_RE.fullmatch(job_id):
            return None
        return self._jobs.get(job_id)

    def cleanup_job_files(self, job_id: str) -> None:
        """Delete the isolated /tmp/downloads/{job_id}/ folder immediately."""
        record = self._jobs.get(job_id)
        if record is not None:
            shutil.rmtree(record.job_dir, ignore_errors=True)
            record.file_path = None
            record.downloaded_at = time.monotonic()
            record.updated_at = time.monotonic()
        elif _JOB_ID_RE.fullmatch(job_id):
            shutil.rmtree(self.base_dir / job_id, ignore_errors=True)

    def cleanup_expired(self) -> int:
        """Remove jobs and directories that have exceeded the configured TTL."""
        now = time.monotonic()
        removed = 0

        for job_id, record in list(self._jobs.items()):
            is_running = record.task is not None and not record.task.done()
            reference_time = record.completed_at or record.created_at
            expired_finished = (not is_running) and ((now - reference_time) >= self.ttl_sec)
            expired_stuck = is_running and ((now - record.created_at) >= (self.ttl_sec + settings.download_timeout_sec))

            if expired_finished or expired_stuck:
                if is_running and record.task is not None:
                    record.task.cancel()
                shutil.rmtree(record.job_dir, ignore_errors=True)
                self._jobs.pop(job_id, None)
                removed += 1

        removed += self._sweep_orphaned_dirs(force=False)
        return removed

    def _sweep_orphaned_dirs(self, *, force: bool) -> int:
        if not self.base_dir.exists():
            return 0
        wall_now = time.time()
        removed = 0
        for child in list(self.base_dir.iterdir()):
            if not child.is_dir():
                continue
            if child.name in self._jobs:
                continue
            try:
                age_sec = wall_now - child.stat().st_mtime
            except OSError:
                continue
            if force or age_sec >= self.ttl_sec:
                shutil.rmtree(child, ignore_errors=True)
                removed += 1
        return removed

    async def _cleanup_loop(self) -> None:
        while True:
            await asyncio.sleep(self.cleanup_interval_sec)
            self.cleanup_expired()

    async def _run_job(self, record: JobRecord) -> None:
        def _on_progress(status: str, progress: float, speed: str | None) -> None:
            if status in ("inspecting", "downloading", "processing"):
                record.status = status  # type: ignore[assignment]
            record.progress = round(min(100.0, max(0.0, progress)), 1)
            record.speed = speed
            record.updated_at = time.monotonic()

        try:
            record.status = "downloading"
            record.updated_at = time.monotonic()

            if record.engine == "direct":
                output_file = await download_direct(
                    record.url,
                    record.job_dir,
                    _on_progress,
                    max_file_mb=self.max_file_mb,
                )
            elif record.engine == "gallery":
                output_file = await download_gallery(
                    record.url,
                    record.job_dir,
                    _on_progress,
                    filename_style=record.filename_style,
                    max_file_mb=self.max_file_mb,
                )
            else:
                output_file = await download_media(
                    url=record.url,
                    output_dir=record.job_dir,
                    mode=record.mode,
                    format_id=record.format_id,
                    audio_format=record.audio_format,
                    audio_bitrate=record.audio_bitrate,
                    filename_style=record.filename_style,
                    max_file_mb=self.max_file_mb,
                    on_progress=_on_progress,
                )

            record.file_path = output_file
            record.filename = sanitize_filename(output_file.name)
            record.filesize = output_file.stat().st_size
            record.progress = 100.0
            record.speed = None
            record.status = "ready"
            record.completed_at = time.monotonic()
            record.updated_at = record.completed_at
        except asyncio.CancelledError:
            shutil.rmtree(record.job_dir, ignore_errors=True)
            raise
        except Exception as exc:
            record.status = "error"
            record.error = str(exc) or "Terjadi kesalahan saat mengunduh media."
            record.speed = None
            record.completed_at = time.monotonic()
            record.updated_at = record.completed_at
            shutil.rmtree(record.job_dir, ignore_errors=True)


job_manager = JobManager()
