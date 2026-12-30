from __future__ import annotations

from fastapi import APIRouter

from app.schemas import HealthResponse
from app.services.ytdlp_service import get_ytdlp_version, is_ffmpeg_available

router = APIRouter(prefix="/api", tags=["health"])


@router.get("/health", response_model=HealthResponse)
async def health_check() -> HealthResponse:
    return HealthResponse(
        status="ok",
        ytdlp_version=get_ytdlp_version(),
        ffmpeg_available=is_ffmpeg_available(),
    )
