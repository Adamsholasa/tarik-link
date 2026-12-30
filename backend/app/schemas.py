from __future__ import annotations

from typing import Literal

from pydantic import BaseModel, Field

MediaMode = Literal["auto", "video", "audio", "gallery", "direct"]
MediaType = Literal["video", "audio", "gallery", "direct"]
EngineType = Literal["ytdlp", "gallery", "direct"]
AudioFormat = Literal["mp3", "m4a"]
JobStatus = Literal["inspecting", "downloading", "processing", "ready", "error"]


class HealthResponse(BaseModel):
    status: str = "ok"
    ytdlp_version: str | None = None
    ffmpeg_available: bool = False


class InspectRequest(BaseModel):
    url: str = Field(..., min_length=1, max_length=2048)
    mode: MediaMode = "auto"


class FormatOption(BaseModel):
    format_id: str
    label: str
    ext: str
    resolution: str | None = None
    filesize: int | None = None
    filesize_approx: int | None = None
    vcodec: str | None = None
    acodec: str | None = None
    type: MediaType = "video"


class InspectResponse(BaseModel):
    platform: str
    title: str
    thumbnail: str | None = None
    duration: float | None = None
    type: MediaType
    engine: EngineType = "ytdlp"
    formats: list[FormatOption] = Field(default_factory=list)


class DownloadRequest(BaseModel):
    url: str = Field(..., min_length=1, max_length=2048)
    mode: MediaMode = "auto"
    format_id: str | None = Field(default=None, max_length=64)
    audio_format: AudioFormat | None = None


class DownloadResponse(BaseModel):
    job_id: str
    status: JobStatus


class JobStatusResponse(BaseModel):
    job_id: str
    status: JobStatus
    progress: float = Field(default=0.0, ge=0.0, le=100.0)
    speed: str | None = None
    filename: str | None = None
    error: str | None = None
    filesize: int | None = None
