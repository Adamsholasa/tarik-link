from __future__ import annotations

from typing import Literal

from pydantic import BaseModel, Field

MediaMode = Literal["auto", "video", "audio", "mute", "gallery", "direct"]
MediaType = Literal["video", "audio", "gallery", "direct"]
EngineType = Literal["ytdlp", "gallery", "direct"]
AudioFormat = Literal["best", "mp3", "m4a", "opus", "wav"]
AudioBitrate = Literal["128", "192", "320"]
FilenameStyle = Literal["classic", "pretty", "basic", "nerdy"]
DeliveryMode = Literal["job", "redirect"]
PickerItemType = Literal["photo", "video"]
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


class PickerItem(BaseModel):
    index: int
    type: PickerItemType = "photo"
    url: str
    thumb: str | None = None
    filename: str


class InspectResponse(BaseModel):
    platform: str
    title: str
    thumbnail: str | None = None
    duration: float | None = None
    type: MediaType
    engine: EngineType = "ytdlp"
    formats: list[FormatOption] = Field(default_factory=list)
    picker_items: list[PickerItem] = Field(default_factory=list)
    picker_audio_url: str | None = None
    picker_audio_filename: str | None = None


class DownloadRequest(BaseModel):
    url: str = Field(..., min_length=1, max_length=2048)
    mode: MediaMode = "auto"
    format_id: str | None = Field(default=None, max_length=64)
    audio_format: AudioFormat | None = "best"
    audio_bitrate: AudioBitrate = "128"
    filename_style: FilenameStyle = "pretty"
    force_proxy: bool = False


class DownloadResponse(BaseModel):
    job_id: str | None = None
    status: JobStatus
    delivery: DeliveryMode = "job"
    direct_url: str | None = None
    filename: str | None = None


class JobStatusResponse(BaseModel):
    job_id: str
    status: JobStatus
    progress: float = Field(default=0.0, ge=0.0, le=100.0)
    speed: str | None = None
    filename: str | None = None
    error: str | None = None
    filesize: int | None = None
