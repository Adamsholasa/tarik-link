from __future__ import annotations

import mimetypes
from collections.abc import Iterator
from pathlib import Path

from fastapi import APIRouter, Depends, HTTPException
from fastapi.responses import StreamingResponse
from starlette.background import BackgroundTask

from app.schemas import (
    DownloadRequest,
    DownloadResponse,
    InspectRequest,
    InspectResponse,
    JobStatusResponse,
)
from app.services.direct_service import DirectServiceError, inspect_direct
from app.services.gallery_service import GalleryServiceError, inspect_gallery
from app.services.job_manager import job_manager
from app.services.rate_limiter import enforce_download_rate_limit, enforce_inspect_rate_limit
from app.services.url_router import InvalidURLError, detect_route
from app.services.ytdlp_service import YtdlpServiceError, inspect_url, resolve_redirect
from app.utils.sanitize import build_content_disposition, sanitize_filename

_STREAM_CHUNK_SIZE = 64 * 1024

router = APIRouter(prefix="/api", tags=["downloader"])


def _iter_file_chunks(file_path: Path, chunk_size: int = _STREAM_CHUNK_SIZE) -> Iterator[bytes]:
    with file_path.open("rb") as handle:
        while True:
            chunk = handle.read(chunk_size)
            if not chunk:
                break
            yield chunk


@router.post("/inspect", response_model=InspectResponse, dependencies=[Depends(enforce_inspect_rate_limit)])
async def inspect_link(payload: InspectRequest) -> InspectResponse:
    try:
        route = await detect_route(payload.url, payload.mode)
    except InvalidURLError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc

    try:
        if route.engine == "direct":
            return await inspect_direct(route.url)
        if route.engine == "gallery":
            return await inspect_gallery(route.url)
        return await inspect_url(route.url, payload.mode)
    except InvalidURLError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except (DirectServiceError, GalleryServiceError, YtdlpServiceError) as exc:
        raise HTTPException(status_code=exc.status_code, detail=str(exc)) from exc


@router.post("/download", response_model=DownloadResponse, dependencies=[Depends(enforce_download_rate_limit)])
async def start_download(payload: DownloadRequest) -> DownloadResponse:
    try:
        route = await detect_route(payload.url, payload.mode)
    except InvalidURLError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc

    if route.engine == "ytdlp" and not payload.force_proxy:
        try:
            redirected = await resolve_redirect(
                route.url,
                mode=payload.mode,
                format_id=payload.format_id,
                audio_format=payload.audio_format,
                filename_style=payload.filename_style,
                force_proxy=payload.force_proxy,
            )
        except InvalidURLError as exc:
            raise HTTPException(status_code=400, detail=str(exc)) from exc
        except YtdlpServiceError as exc:
            raise HTTPException(status_code=exc.status_code, detail=str(exc)) from exc

        if redirected is not None:
            return DownloadResponse(
                job_id=None,
                status="ready",
                delivery="redirect",
                direct_url=redirected.direct_url,
                filename=redirected.filename,
            )

    record = job_manager.create_job(
        url=route.url,
        engine=route.engine,
        mode=payload.mode,
        format_id=payload.format_id,
        audio_format=payload.audio_format,
        audio_bitrate=payload.audio_bitrate,
        filename_style=payload.filename_style,
    )
    return DownloadResponse(
        job_id=record.job_id,
        status=record.status,
        delivery="job",
    )


@router.get("/status/{job_id}", response_model=JobStatusResponse)
async def get_download_status(job_id: str) -> JobStatusResponse:
    record = job_manager.get_job(job_id)
    if record is None:
        raise HTTPException(status_code=404, detail="Job tidak ditemukan atau sudah kedaluwarsa.")

    return JobStatusResponse(
        job_id=record.job_id,
        status=record.status,
        progress=record.progress,
        speed=record.speed,
        filename=record.filename,
        error=record.error,
        filesize=record.filesize,
    )


@router.get("/file/{job_id}")
async def download_file(job_id: str) -> StreamingResponse:
    record = job_manager.get_job(job_id)
    if record is None:
        raise HTTPException(status_code=404, detail="Job tidak ditemukan atau sudah kedaluwarsa.")

    if record.status == "error":
        raise HTTPException(status_code=400, detail=record.error or "Tugas unduhan gagal diproses.")

    if record.status != "ready":
        raise HTTPException(status_code=409, detail="File belum siap untuk diunduh.")

    file_path = record.file_path
    if file_path is None or not file_path.is_file():
        raise HTTPException(
            status_code=410,
            detail="File sudah dihapus setelah selesai diunduh atau melewati batas TTL.",
        )

    safe_filename = sanitize_filename(record.filename or file_path.name)
    file_size = file_path.stat().st_size
    media_type = mimetypes.guess_type(safe_filename)[0] or "application/octet-stream"

    headers = {
        "Content-Disposition": build_content_disposition(safe_filename),
        "Content-Length": str(file_size),
        "Cache-Control": "no-store",
    }

    return StreamingResponse(
        _iter_file_chunks(file_path),
        media_type=media_type,
        headers=headers,
        background=BackgroundTask(job_manager.cleanup_job_files, job_id),
    )
