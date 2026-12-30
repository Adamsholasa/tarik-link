from __future__ import annotations

import asyncio
import json
import re
import shutil
import subprocess
import sys
import time
from collections.abc import Callable
from pathlib import Path
from typing import Any

from app.config import settings
from app.schemas import AudioFormat, FormatOption, InspectResponse, MediaMode, MediaType

_SAFE_FORMAT_ID_RE = re.compile(r"^[A-Za-z0-9][A-Za-z0-9_+.-]{0,63}$")
_HEIGHT_PRESET_RE = re.compile(r"^(\d{3,4})p$")
_PERCENT_RE = re.compile(r"([0-9]+(?:\.[0-9]+)?)")
_IGNORED_EXTENSIONS = frozenset({".part", ".ytdl", ".temp", ".tmp"})

ProgressCallback = Callable[[str, float, str | None], None]


class YtdlpServiceError(RuntimeError):
    """Raised when yt-dlp inspect or download fails."""

    def __init__(self, message: str, *, status_code: int = 422) -> None:
        super().__init__(message)
        self.status_code = status_code


def _ytdlp_base_cmd() -> list[str]:
    binary = shutil.which("yt-dlp")
    if binary:
        return [binary]
    return [sys.executable, "-m", "yt_dlp"]


def is_ffmpeg_available() -> bool:
    return shutil.which("ffmpeg") is not None


def get_ytdlp_version() -> str | None:
    try:
        from yt_dlp.version import __version__  # type: ignore[import-not-found]

        return str(__version__)
    except Exception:
        pass

    try:
        proc = subprocess.run(
            [*_ytdlp_base_cmd(), "--version"],
            capture_output=True,
            text=True,
            timeout=5,
            check=False,
        )
        if proc.returncode == 0:
            version = proc.stdout.strip()
            return version or None
    except Exception:
        return None
    return None


async def _terminate_process(proc: asyncio.subprocess.Process) -> None:
    if proc.returncode is not None:
        return
    try:
        proc.terminate()
    except ProcessLookupError:
        return
    try:
        await asyncio.wait_for(proc.wait(), timeout=2.0)
    except asyncio.TimeoutError:
        try:
            proc.kill()
        except ProcessLookupError:
            return
        await proc.wait()


def _extract_error_message(stderr_text: str, fallback: str) -> str:
    lines = [line.strip() for line in stderr_text.splitlines() if line.strip()]
    for line in reversed(lines):
        if "ERROR:" in line:
            return line.split("ERROR:", 1)[1].strip()
    return lines[-1] if lines else fallback


def _estimate_size(fmt: dict[str, Any]) -> int | None:
    size = fmt.get("filesize")
    if isinstance(size, (int, float)) and size > 0:
        return int(size)
    approx = fmt.get("filesize_approx")
    if isinstance(approx, (int, float)) and approx > 0:
        return int(approx)
    return None


def _build_format_options(info: dict[str, Any], mode: MediaMode) -> tuple[MediaType, list[FormatOption]]:
    raw_formats = info.get("formats") or []

    # Pick best audio stream size to estimate merged video+audio size.
    best_audio_size: int | None = None
    best_audio_codec: str | None = None
    for fmt in raw_formats:
        vcodec = fmt.get("vcodec")
        acodec = fmt.get("acodec")
        if vcodec == "none" and acodec and acodec != "none":
            size = _estimate_size(fmt)
            if size and (best_audio_size is None or size > best_audio_size):
                best_audio_size = size
                best_audio_codec = str(acodec)

    # Group best stream per distinct video height.
    by_height: dict[int, dict[str, Any]] = {}
    for fmt in raw_formats:
        vcodec = fmt.get("vcodec")
        height = fmt.get("height")
        if not height or not isinstance(height, int) or height < 144:
            continue
        if vcodec == "none":
            continue

        existing = by_height.get(height)
        cur_score = (
            1 if fmt.get("ext") == "mp4" else 0,
            1 if fmt.get("acodec") not in (None, "none") else 0,
            float(fmt.get("tbr") or 0.0),
        )
        if existing is None:
            by_height[height] = {"fmt": fmt, "score": cur_score}
        elif cur_score > existing["score"]:
            by_height[height] = {"fmt": fmt, "score": cur_score}

    has_video = bool(by_height) or (info.get("vcodec") not in (None, "none") and bool(info.get("url")))
    options: list[FormatOption] = []

    if mode != "audio" and has_video:
        top_height = max(by_height) if by_height else None
        top_fmt = by_height[top_height]["fmt"] if top_height is not None else info
        top_size = _estimate_size(top_fmt)
        if top_size and top_fmt.get("acodec") in (None, "none") and best_audio_size:
            top_size += best_audio_size

        options.append(
            FormatOption(
                format_id="best",
                label="Best Quality (Auto)",
                ext="mp4",
                resolution=f"{top_height}p" if top_height else None,
                filesize=top_size,
                vcodec=str(top_fmt.get("vcodec")) if top_fmt.get("vcodec") else None,
                acodec=str(top_fmt.get("acodec")) if top_fmt.get("acodec") not in (None, "none") else best_audio_codec,
                type="video",
            )
        )

        for height in sorted(by_height.keys(), reverse=True):
            fmt = by_height[height]["fmt"]
            size = _estimate_size(fmt)
            has_audio = fmt.get("acodec") not in (None, "none")
            approx_total = size
            if size and not has_audio and best_audio_size:
                approx_total = size + best_audio_size
            width = fmt.get("width")
            resolution = f"{width}x{height}" if isinstance(width, int) and width > 0 else f"{height}p"
            options.append(
                FormatOption(
                    format_id=f"{height}p",
                    label=f"Video {height}p (MP4)",
                    ext="mp4",
                    resolution=resolution,
                    filesize=size if has_audio else None,
                    filesize_approx=approx_total,
                    vcodec=str(fmt.get("vcodec")) if fmt.get("vcodec") else None,
                    acodec=str(fmt.get("acodec")) if has_audio else best_audio_codec,
                    type="video",
                )
            )

    options.append(
        FormatOption(
            format_id="audio_mp3",
            label="Audio Only (MP3)",
            ext="mp3",
            filesize_approx=best_audio_size,
            acodec="mp3",
            type="audio",
        )
    )
    options.append(
        FormatOption(
            format_id="audio_m4a",
            label="Audio Only (M4A)",
            ext="m4a",
            filesize_approx=best_audio_size,
            acodec="m4a",
            type="audio",
        )
    )

    media_type: MediaType = "audio" if (mode == "audio" or not has_video) else "video"
    return media_type, options


async def inspect_url(url: str, mode: MediaMode = "auto") -> InspectResponse:
    """Fetch media metadata and selectable formats via `yt-dlp --dump-json`."""
    cmd = [
        *_ytdlp_base_cmd(),
        "--dump-json",
        "--no-playlist",
        "--no-warnings",
        "--skip-download",
        "--",
        url,
    ]

    try:
        proc = await asyncio.create_subprocess_exec(
            *cmd,
            stdout=asyncio.subprocess.PIPE,
            stderr=asyncio.subprocess.PIPE,
        )
    except FileNotFoundError as exc:
        raise YtdlpServiceError("yt-dlp tidak ditemukan di server.", status_code=503) from exc

    try:
        stdout_bytes, stderr_bytes = await asyncio.wait_for(
            proc.communicate(),
            timeout=settings.inspect_timeout_sec,
        )
    except asyncio.TimeoutError as exc:
        await _terminate_process(proc)
        raise YtdlpServiceError("Waktu analisis link habis (timeout).", status_code=504) from exc
    except asyncio.CancelledError:
        await _terminate_process(proc)
        raise

    if proc.returncode != 0:
        stderr_text = stderr_bytes.decode("utf-8", errors="replace")
        detail = _extract_error_message(stderr_text, "Gagal menganalisis tautan media.")
        raise YtdlpServiceError(detail, status_code=422)

    stdout_text = stdout_bytes.decode("utf-8", errors="replace").strip()
    info: dict[str, Any] | None = None
    for line in stdout_text.splitlines():
        candidate = line.strip()
        if not candidate:
            continue
        try:
            parsed = json.loads(candidate)
            if isinstance(parsed, dict):
                info = parsed
                break
        except json.JSONDecodeError:
            continue

    if info is None:
        raise YtdlpServiceError("Metadata media tidak dapat dibaca dari tautan tersebut.", status_code=422)

    platform = str(info.get("extractor_key") or info.get("extractor") or "Unknown")
    title = str(info.get("title") or "Untitled Media").strip() or "Untitled Media"
    thumbnail = info.get("thumbnail")
    duration = info.get("duration")
    media_type, formats = _build_format_options(info, mode)

    return InspectResponse(
        platform=platform,
        title=title,
        thumbnail=str(thumbnail) if thumbnail else None,
        duration=float(duration) if isinstance(duration, (int, float)) else None,
        type=media_type,
        engine="ytdlp",
        formats=formats,
    )


def _validate_format_id(format_id: str | None) -> str | None:
    if format_id is None:
        return None
    cleaned = format_id.strip()
    if not cleaned:
        return None
    if not _SAFE_FORMAT_ID_RE.fullmatch(cleaned):
        raise YtdlpServiceError("format_id tidak valid.", status_code=400)
    return cleaned


def _build_download_args(
    url: str,
    output_dir: Path,
    mode: MediaMode,
    format_id: str | None,
    audio_format: AudioFormat | None,
    max_file_mb: int,
) -> list[str]:
    clean_format_id = _validate_format_id(format_id)
    has_ffmpeg = is_ffmpeg_available()

    is_audio = (
        mode == "audio"
        or audio_format is not None
        or clean_format_id in ("audio_mp3", "audio_m4a")
    )

    output_template = str(output_dir / "%(title).120B.%(ext)s")
    cmd = [
        *_ytdlp_base_cmd(),
        "--no-playlist",
        "--no-warnings",
        "--newline",
        "--progress",
        "--no-overwrites",
        "--max-filesize",
        f"{max_file_mb}M",
        "--progress-template",
        "download:AGY_DL|%(progress._percent_str)s|%(progress._speed_str)s|%(progress.status)s",
        "--progress-template",
        "postprocess:AGY_PP|%(progress.status)s",
        "-o",
        output_template,
    ]

    if is_audio:
        target_audio: AudioFormat = audio_format or ("m4a" if clean_format_id == "audio_m4a" else "mp3")
        if not has_ffmpeg:
            raise YtdlpServiceError(
                "FFmpeg tidak tersedia di server untuk konversi audio MP3/M4A.",
                status_code=503,
            )
        cmd.extend(
            [
                "-f",
                "bestaudio/best",
                "-x",
                "--audio-format",
                target_audio,
                "--audio-quality",
                "0",
            ]
        )
    else:
        height_match = _HEIGHT_PRESET_RE.fullmatch(clean_format_id) if clean_format_id else None
        if clean_format_id is None or clean_format_id == "best":
            if has_ffmpeg:
                cmd.extend(["-f", "bv*+ba/b", "--merge-output-format", "mp4"])
            else:
                cmd.extend(["-f", "b[ext=mp4]/b"])
        elif height_match:
            height = int(height_match.group(1))
            if has_ffmpeg:
                cmd.extend(
                    [
                        "-f",
                        f"bv*[height<={height}]+ba/b[height<={height}]/best",
                        "--merge-output-format",
                        "mp4",
                    ]
                )
            else:
                cmd.extend(["-f", f"b[height<={height}][ext=mp4]/b[height<={height}]/b"])
        else:
            if has_ffmpeg and "+" not in clean_format_id:
                cmd.extend(["-f", f"{clean_format_id}+ba/{clean_format_id}", "--merge-output-format", "mp4"])
            else:
                cmd.extend(["-f", clean_format_id])

    cmd.extend(["--", url])
    return cmd


def _parse_progress_line(line: str) -> tuple[str, float, str | None] | None:
    if line.startswith("AGY_DL|"):
        parts = line.split("|")
        if len(parts) >= 4:
            raw_percent = parts[1].strip()
            raw_speed = parts[2].strip()
            raw_status = parts[3].strip().lower()
            percent_match = _PERCENT_RE.search(raw_percent)
            pct = float(percent_match.group(1)) if percent_match else 0.0
            speed = None if raw_speed in ("", "NA", "N/A", "Unknown") else raw_speed
            if raw_status == "finished":
                return ("processing", 99.0, None)
            return ("downloading", min(99.0, max(0.0, pct)), speed)
    elif line.startswith("AGY_PP|"):
        return ("processing", 99.0, None)
    elif line.startswith("[Merger]") or line.startswith("[ExtractAudio]") or line.startswith("[Fixup"):
        return ("processing", 99.0, None)
    return None


def _pick_output_file(output_dir: Path) -> Path | None:
    candidates = [
        item
        for item in output_dir.iterdir()
        if item.is_file() and item.suffix.lower() not in _IGNORED_EXTENSIONS
    ]
    if not candidates:
        return None
    candidates.sort(key=lambda item: (item.stat().st_mtime, item.stat().st_size), reverse=True)
    return candidates[0]


async def download_media(
    url: str,
    output_dir: Path,
    *,
    mode: MediaMode = "auto",
    format_id: str | None = None,
    audio_format: AudioFormat | None = None,
    max_file_mb: int | None = None,
    on_progress: ProgressCallback | None = None,
) -> Path:
    """Download media into an isolated directory using yt-dlp (and FFmpeg merge/convert)."""
    limit_mb = max_file_mb or settings.max_file_mb
    limit_bytes = limit_mb * 1024 * 1024
    output_dir.mkdir(parents=True, exist_ok=True)

    cmd = _build_download_args(
        url=url,
        output_dir=output_dir,
        mode=mode,
        format_id=format_id,
        audio_format=audio_format,
        max_file_mb=limit_mb,
    )

    try:
        proc = await asyncio.create_subprocess_exec(
            *cmd,
            stdout=asyncio.subprocess.PIPE,
            stderr=asyncio.subprocess.PIPE,
        )
    except FileNotFoundError as exc:
        raise YtdlpServiceError("yt-dlp tidak ditemukan di server.", status_code=503) from exc

    stderr_chunks: list[str] = []

    async def _read_stdout() -> None:
        assert proc.stdout is not None
        while True:
            raw_line = await proc.stdout.readline()
            if not raw_line:
                break
            line = raw_line.decode("utf-8", errors="replace").strip()
            parsed = _parse_progress_line(line)
            if parsed and on_progress:
                on_progress(*parsed)

    async def _read_stderr() -> None:
        assert proc.stderr is not None
        total_len = 0
        while True:
            raw_line = await proc.stderr.readline()
            if not raw_line:
                break
            text = raw_line.decode("utf-8", errors="replace")
            if total_len < 16_384:
                stderr_chunks.append(text)
                total_len += len(text)

    deadline = time.monotonic() + settings.download_timeout_sec
    try:
        await asyncio.wait_for(
            asyncio.gather(_read_stdout(), _read_stderr(), proc.wait()),
            timeout=max(1.0, deadline - time.monotonic()),
        )
    except asyncio.TimeoutError as exc:
        await _terminate_process(proc)
        raise YtdlpServiceError("Unduhan melebihi batas waktu (timeout).", status_code=504) from exc
    except asyncio.CancelledError:
        await _terminate_process(proc)
        raise

    if proc.returncode != 0:
        detail = _extract_error_message("".join(stderr_chunks), "Gagal mengunduh media.")
        raise YtdlpServiceError(detail, status_code=422)

    output_file = _pick_output_file(output_dir)
    if output_file is None:
        raise YtdlpServiceError(
            "File hasil unduhan tidak ditemukan (kemungkinan melebihi batas ukuran maksimum).",
            status_code=422,
        )

    actual_size = output_file.stat().st_size
    if actual_size > limit_bytes:
        output_file.unlink(missing_ok=True)
        raise YtdlpServiceError(
            f"Ukuran file melebihi batas maksimum {limit_mb} MB.",
            status_code=413,
        )

    return output_file
