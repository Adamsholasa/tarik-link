from __future__ import annotations

import asyncio
import json
import re
import shutil
import subprocess
import sys
import time
from collections.abc import Callable
from dataclasses import dataclass
from pathlib import Path
from typing import Any

from urllib.parse import urlsplit

from app import config
from app.config import settings
from app.schemas import (
    AudioBitrate,
    AudioFormat,
    FilenameStyle,
    FormatOption,
    InspectResponse,
    MediaMode,
    MediaType,
)
from app.services.url_router import validate_public_url_async
from app.utils.errors import map_extractor_error
from app.utils.sanitize import format_output_filename, sanitize_filename

_SAFE_FORMAT_ID_RE = re.compile(r"^[A-Za-z0-9][A-Za-z0-9_+.-]{0,63}$")
_HEIGHT_PRESET_RE = re.compile(r"^(\d{3,4})p$")
_PERCENT_RE = re.compile(r"([0-9]+(?:\.[0-9]+)?)")
_IGNORED_EXTENSIONS = frozenset({".part", ".ytdl", ".temp", ".tmp"})
_DISALLOWED_STREAM_PROTOCOLS = (
    "m3u8",
    "dash",
    "ism",
    "rtmp",
    "rtsp",
    "mms",
    "f4m",
)
_LOSSY_AUDIO_FORMATS = frozenset({"mp3", "m4a", "opus"})
_CONVERTIBLE_AUDIO_FORMATS = frozenset({"mp3", "m4a", "opus", "wav"})
_COOKIE_BOUND_EXTRACTORS = ("tiktok", "youtube", "instagram", "facebook", "bilibili")
_COOKIE_BOUND_HOST_SUFFIXES = (
    "tiktok.com",
    "tiktokcdn.com",
    "tiktokcdn-us.com",
    "tiktokcdn-eu.com",
    "tiktokv.com",
    "muscdn.com",
    "youtube.com",
    "youtu.be",
    "googlevideo.com",
    "instagram.com",
    "cdninstagram.com",
    "facebook.com",
    "fb.watch",
    "fbcdn.net",
    "bilibili.com",
    "b23.tv",
    "bilivideo.com",
    "bilivideo.cn",
    "hdslb.com",
)
_RESTRICTED_REDIRECT_HEADER_KEYS = frozenset(
    {"cookie", "referer", "authorization", "origin", "x-ig-app-id"}
)

ProgressCallback = Callable[[str, float, str | None], None]


@dataclass(frozen=True)
class RedirectCandidate:
    direct_url: str
    filename: str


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


def _resolve_cookies_args() -> list[str]:
    cookies_file = config.settings.ytdlp_cookies_file
    if cookies_file and cookies_file.is_file():
        return ["--cookies", str(cookies_file)]
    return []


def _host_matches_suffix(url_value: str, suffixes: tuple[str, ...]) -> bool:
    host = (urlsplit(url_value).hostname or "").strip(".").lower()
    if not host:
        return False
    return any(host == suffix or host.endswith(f".{suffix}") for suffix in suffixes)


def _has_restricted_redirect_headers(headers: Any) -> bool:
    if not isinstance(headers, dict):
        return False
    for key, value in headers.items():
        if str(key).strip().lower() in _RESTRICTED_REDIRECT_HEADER_KEYS and str(value or "").strip():
            return True
    return False


def _requires_server_proxy(source_url: str, info: dict[str, Any], selected: dict[str, Any]) -> bool:
    """Return True when the CDN binds streams to cookies, Referer, or server IP."""
    for field in ("extractor_key", "extractor", "ie_key"):
        raw = str(info.get(field) or "").strip().lower()
        if raw and any(name in raw for name in _COOKIE_BOUND_EXTRACTORS):
            return True

    candidate_url = str(selected.get("url") or "")
    if _host_matches_suffix(source_url, _COOKIE_BOUND_HOST_SUFFIXES):
        return True
    if candidate_url and _host_matches_suffix(candidate_url, _COOKIE_BOUND_HOST_SUFFIXES):
        return True

    if _has_restricted_redirect_headers(info.get("http_headers")):
        return True
    if _has_restricted_redirect_headers(selected.get("http_headers")):
        return True
    return False


def _extract_error_message(stderr_text: str, fallback: str) -> str:
    return map_extractor_error(stderr_text, fallback)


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

    # Pick best audio stream size and ext/codec for estimating and presenting audio options.
    best_audio_size: int | None = None
    best_audio_codec: str | None = None
    best_audio_ext: str = "m4a"
    for fmt in raw_formats:
        vcodec = fmt.get("vcodec")
        acodec = fmt.get("acodec")
        if vcodec == "none" and acodec and acodec != "none":
            size = _estimate_size(fmt)
            if size and (best_audio_size is None or size > best_audio_size):
                best_audio_size = size
                best_audio_codec = str(acodec)
                if fmt.get("ext"):
                    best_audio_ext = str(fmt["ext"])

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
    is_mute = mode == "mute"

    if mode != "audio" and has_video:
        top_height = max(by_height) if by_height else None
        top_fmt = by_height[top_height]["fmt"] if top_height is not None else info
        top_size = _estimate_size(top_fmt)
        if top_size and not is_mute and top_fmt.get("acodec") in (None, "none") and best_audio_size:
            top_size += best_audio_size

        options.append(
            FormatOption(
                format_id="best",
                label="Best Video (Tanpa Audio)" if is_mute else "Best Quality (Auto)",
                ext="mp4",
                resolution=f"{top_height}p" if top_height else None,
                filesize=top_size,
                vcodec=str(top_fmt.get("vcodec")) if top_fmt.get("vcodec") else None,
                acodec="none"
                if is_mute
                else (
                    str(top_fmt.get("acodec"))
                    if top_fmt.get("acodec") not in (None, "none")
                    else best_audio_codec
                ),
                type="video",
            )
        )

        for height in sorted(by_height.keys(), reverse=True):
            fmt = by_height[height]["fmt"]
            size = _estimate_size(fmt)
            has_audio = fmt.get("acodec") not in (None, "none")
            approx_total = size
            if size and not is_mute and not has_audio and best_audio_size:
                approx_total = size + best_audio_size
            width = fmt.get("width")
            resolution = f"{width}x{height}" if isinstance(width, int) and width > 0 else f"{height}p"
            options.append(
                FormatOption(
                    format_id=f"{height}p",
                    label=f"Video {height}p (Mute)" if is_mute else f"Video {height}p (MP4)",
                    ext="mp4",
                    resolution=resolution,
                    filesize=size if (has_audio or is_mute) else None,
                    filesize_approx=approx_total,
                    vcodec=str(fmt.get("vcodec")) if fmt.get("vcodec") else None,
                    acodec="none" if is_mute else (str(fmt.get("acodec")) if has_audio else best_audio_codec),
                    type="video",
                )
            )

    if not is_mute:
        options.extend(
            [
                FormatOption(
                    format_id="audio_best",
                    label="Audio Only (Best / Asli)",
                    ext=best_audio_ext,
                    filesize_approx=best_audio_size,
                    acodec=best_audio_codec or "best",
                    type="audio",
                ),
                FormatOption(
                    format_id="audio_mp3",
                    label="Audio Only (MP3)",
                    ext="mp3",
                    filesize_approx=best_audio_size,
                    acodec="mp3",
                    type="audio",
                ),
                FormatOption(
                    format_id="audio_m4a",
                    label="Audio Only (M4A)",
                    ext="m4a",
                    filesize_approx=best_audio_size,
                    acodec="m4a",
                    type="audio",
                ),
                FormatOption(
                    format_id="audio_opus",
                    label="Audio Only (OPUS)",
                    ext="opus",
                    filesize_approx=best_audio_size,
                    acodec="opus",
                    type="audio",
                ),
                FormatOption(
                    format_id="audio_wav",
                    label="Audio Only (WAV)",
                    ext="wav",
                    filesize_approx=best_audio_size,
                    acodec="wav",
                    type="audio",
                ),
            ]
        )

    media_type: MediaType = "audio" if (mode == "audio" or not has_video) else "video"
    return media_type, options


async def fetch_info_json(url: str) -> dict[str, Any]:
    """Fetch raw metadata JSON via `yt-dlp --dump-json`."""
    cmd = [
        *_ytdlp_base_cmd(),
        *_resolve_cookies_args(),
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
    for line in stdout_text.splitlines():
        candidate = line.strip()
        if not candidate:
            continue
        try:
            parsed = json.loads(candidate)
            if isinstance(parsed, dict):
                return parsed
        except json.JSONDecodeError:
            continue

    raise YtdlpServiceError("Metadata media tidak dapat dibaca dari tautan tersebut.", status_code=422)


async def inspect_url(url: str, mode: MediaMode = "auto") -> InspectResponse:
    """Fetch media metadata and selectable formats via `yt-dlp --dump-json`."""
    info = await fetch_info_json(url)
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


def _resolve_audio_target(
    mode: MediaMode,
    clean_format_id: str | None,
    audio_format: AudioFormat | None,
) -> tuple[bool, AudioFormat | None]:
    explicit_from_id: AudioFormat | None = None
    if clean_format_id in ("audio_best", "audio_mp3", "audio_m4a", "audio_opus", "audio_wav"):
        explicit_from_id = clean_format_id.removeprefix("audio_")  # type: ignore[assignment]

    is_audio = mode == "audio" or explicit_from_id is not None or (
        audio_format is not None and audio_format != "best"
    )
    if not is_audio:
        return False, None

    if audio_format and audio_format != "best":
        return True, audio_format
    if explicit_from_id is not None:
        return True, explicit_from_id
    return True, "best"


def _is_progressive_stream(fmt: dict[str, Any], *, require_audio: bool) -> bool:
    candidate_url = fmt.get("url")
    if not isinstance(candidate_url, str) or not candidate_url.startswith(("http://", "https://")):
        return False

    protocol = str(fmt.get("protocol") or "").lower()
    if any(disallowed in protocol for disallowed in _DISALLOWED_STREAM_PROTOCOLS):
        return False

    ext = str(fmt.get("ext") or "").lower()
    path_part = candidate_url.lower().split("?", 1)[0]
    if ext in ("m3u8", "mpd") or path_part.endswith((".m3u8", ".mpd")):
        return False

    if fmt.get("fragments"):
        return False

    vcodec = fmt.get("vcodec")
    if not vcodec or vcodec == "none":
        return False

    acodec = fmt.get("acodec")
    if require_audio:
        return bool(acodec) and acodec != "none"
    return acodec in (None, "none")


async def resolve_redirect(
    url: str,
    *,
    mode: MediaMode = "auto",
    format_id: str | None = None,
    audio_format: AudioFormat | None = "best",
    filename_style: FilenameStyle = "pretty",
    force_proxy: bool = False,
    info_override: dict[str, Any] | None = None,
) -> RedirectCandidate | None:
    """Return a validated direct CDN URL for single progressive streams when redirect-first applies."""
    if force_proxy:
        return None

    clean_format_id = _validate_format_id(format_id)
    is_audio, _ = _resolve_audio_target(mode, clean_format_id, audio_format)
    if is_audio:
        return None

    info = info_override if info_override is not None else await fetch_info_json(url)
    raw_formats: list[dict[str, Any]] = [f for f in (info.get("formats") or []) if isinstance(f, dict)]
    if not raw_formats and isinstance(info.get("url"), str):
        raw_formats = [info]

    is_mute = mode == "mute"
    require_audio = not is_mute
    progressive = [fmt for fmt in raw_formats if _is_progressive_stream(fmt, require_audio=require_audio)]
    if not progressive:
        return None

    all_heights = [
        int(f["height"])
        for f in raw_formats
        if isinstance(f.get("height"), int) and f.get("vcodec") != "none"
    ]
    max_any_height = max(all_heights, default=0)

    selected: dict[str, Any] | None = None
    height_match = _HEIGHT_PRESET_RE.fullmatch(clean_format_id) if clean_format_id else None

    if clean_format_id is None or clean_format_id == "best":
        progressive.sort(
            key=lambda f: (
                int(f.get("height") or 0),
                1 if f.get("ext") == "mp4" else 0,
                float(f.get("tbr") or 0.0),
            ),
            reverse=True,
        )
        top_prog = progressive[0]
        top_prog_height = int(top_prog.get("height") or 0)
        # Never downgrade e.g. 1080p separate streams into a 360p progressive redirect.
        if max_any_height > 0 and top_prog_height < max_any_height:
            return None
        selected = top_prog
    elif height_match:
        target_height = int(height_match.group(1))
        exact_prog = [f for f in progressive if f.get("height") == target_height]
        if exact_prog:
            exact_prog.sort(
                key=lambda f: (1 if f.get("ext") == "mp4" else 0, float(f.get("tbr") or 0.0)),
                reverse=True,
            )
            selected = exact_prog[0]
        else:
            # If a separate stream at <= target_height is higher than progressive, merge via job instead.
            under_any = [h for h in all_heights if h <= target_height]
            under_prog = [f for f in progressive if isinstance(f.get("height"), int) and int(f["height"]) <= target_height]
            if not under_prog:
                return None
            under_prog.sort(key=lambda f: (int(f.get("height") or 0), float(f.get("tbr") or 0.0)), reverse=True)
            best_under_prog = under_prog[0]
            if under_any and int(best_under_prog.get("height") or 0) < max(under_any):
                return None
            selected = best_under_prog
    else:
        for fmt in progressive:
            if str(fmt.get("format_id") or "") == clean_format_id:
                selected = fmt
                break
        if selected is None:
            return None

    candidate_url = str(selected["url"])
    if _requires_server_proxy(url, info, selected):
        return None
    safe_direct_url = await validate_public_url_async(candidate_url)

    platform = str(info.get("extractor_key") or info.get("extractor") or "media")
    title = str(info.get("title") or "download")
    media_id = str(info.get("id") or "media")
    sel_height = selected.get("height")
    quality = f"{sel_height}p" if isinstance(sel_height, int) and sel_height > 0 else ("mute" if is_mute else "best")
    if is_mute and isinstance(sel_height, int) and sel_height > 0:
        quality = f"{sel_height}p mute"
    codec = str(selected.get("vcodec") or "") or None
    ext = str(selected.get("ext") or "mp4")

    filename = format_output_filename(
        style=filename_style,
        title=title,
        platform=platform,
        media_id=media_id,
        quality=quality,
        codec=codec,
        ext=ext,
        is_audio=False,
    )
    return RedirectCandidate(direct_url=safe_direct_url, filename=filename)


def _build_download_args(
    url: str,
    output_dir: Path,
    mode: MediaMode,
    format_id: str | None,
    audio_format: AudioFormat | None,
    max_file_mb: int,
    audio_bitrate: AudioBitrate = "128",
    *,
    write_info_json: bool = False,
) -> list[str]:
    clean_format_id = _validate_format_id(format_id)
    has_ffmpeg = is_ffmpeg_available()
    is_audio, target_audio = _resolve_audio_target(mode, clean_format_id, audio_format)

    output_template = str(output_dir / "%(title).120B.%(ext)s")
    cmd = [
        *_ytdlp_base_cmd(),
        *_resolve_cookies_args(),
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
    ]
    if write_info_json:
        cmd.append("--write-info-json")
    cmd.extend(["-o", output_template])

    if is_audio:
        resolved_audio = target_audio or "best"
        if resolved_audio == "best":
            cmd.extend(["-f", "bestaudio/best"])
        else:
            if not has_ffmpeg:
                raise YtdlpServiceError(
                    "FFmpeg tidak tersedia di server untuk konversi audio.",
                    status_code=503,
                )
            cmd.extend(
                [
                    "-f",
                    "bestaudio/best",
                    "-x",
                    "--audio-format",
                    resolved_audio,
                ]
            )
            if resolved_audio in _LOSSY_AUDIO_FORMATS:
                cmd.extend(["--audio-quality", f"{audio_bitrate}K"])
    elif mode == "mute":
        height_match = _HEIGHT_PRESET_RE.fullmatch(clean_format_id) if clean_format_id else None
        if height_match:
            height = int(height_match.group(1))
            cmd.extend(["-f", f"bv*[height<={height}]/bv*/b[height<={height}]/b"])
        elif clean_format_id and clean_format_id != "best":
            cmd.extend(["-f", clean_format_id])
        else:
            cmd.extend(["-f", "bv*/b"])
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
        if item.is_file()
        and item.suffix.lower() not in _IGNORED_EXTENSIONS
        and not item.name.endswith(".info.json")
    ]
    if not candidates:
        return None
    candidates.sort(key=lambda item: (item.stat().st_mtime, item.stat().st_size), reverse=True)
    return candidates[0]


def _consume_info_json(output_dir: Path) -> dict[str, Any]:
    meta: dict[str, Any] = {}
    for info_file in sorted(output_dir.glob("*.info.json")):
        if not meta:
            try:
                parsed = json.loads(info_file.read_text(encoding="utf-8", errors="replace"))
                if isinstance(parsed, dict):
                    meta = parsed
            except (OSError, json.JSONDecodeError):
                pass
        info_file.unlink(missing_ok=True)
    return meta


async def _strip_audio_with_ffmpeg(src: Path, output_dir: Path) -> Path:
    ffmpeg_bin = shutil.which("ffmpeg")
    if not ffmpeg_bin:
        return src
    target = output_dir / f"{sanitize_filename(src.stem)}_mute.mp4"
    cmd = [ffmpeg_bin, "-y", "-i", str(src), "-c:v", "copy", "-an", str(target)]
    proc = await asyncio.create_subprocess_exec(
        *cmd,
        stdout=asyncio.subprocess.PIPE,
        stderr=asyncio.subprocess.PIPE,
    )
    try:
        _, _ = await asyncio.wait_for(proc.communicate(), timeout=60)
    except asyncio.TimeoutError:
        await _terminate_process(proc)
        target.unlink(missing_ok=True)
        return src
    if proc.returncode == 0 and target.is_file() and target.stat().st_size > 0:
        src.unlink(missing_ok=True)
        return target
    target.unlink(missing_ok=True)
    return src


async def download_media(
    url: str,
    output_dir: Path,
    *,
    mode: MediaMode = "auto",
    format_id: str | None = None,
    audio_format: AudioFormat | None = "best",
    audio_bitrate: AudioBitrate = "128",
    filename_style: FilenameStyle = "pretty",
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
        audio_bitrate=audio_bitrate,
        write_info_json=True,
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

    info_meta = _consume_info_json(output_dir)

    if proc.returncode != 0:
        detail = _extract_error_message("".join(stderr_chunks), "Gagal mengunduh media.")
        raise YtdlpServiceError(detail, status_code=422)

    output_file = _pick_output_file(output_dir)
    if output_file is None:
        raise YtdlpServiceError(
            "File hasil unduhan tidak ditemukan (kemungkinan melebihi batas ukuran maksimum).",
            status_code=422,
        )

    if mode == "mute":
        if on_progress:
            on_progress("processing", 99.0, None)
        output_file = await _strip_audio_with_ffmpeg(output_file, output_dir)

    actual_size = output_file.stat().st_size
    if actual_size > limit_bytes:
        output_file.unlink(missing_ok=True)
        raise YtdlpServiceError(
            f"Ukuran file melebihi batas maksimum {limit_mb} MB.",
            status_code=413,
        )

    is_audio, resolved_audio = _resolve_audio_target(mode, _validate_format_id(format_id), audio_format)
    if info_meta:
        ext = output_file.suffix.lstrip(".") or (resolved_audio if resolved_audio and resolved_audio != "best" else "mp4")
        height = info_meta.get("height")
        quality = (
            (f"{resolved_audio}" if resolved_audio and resolved_audio != "best" else "audio")
            if is_audio
            else (
                f"{height}p"
                if isinstance(height, int) and height > 0
                else (format_id or "best")
            )
        )
        if mode == "mute" and isinstance(quality, str) and "mute" not in quality:
            quality = f"{quality} mute"
        codec = str(info_meta.get("acodec" if is_audio else "vcodec") or "") or None
        formatted_name = format_output_filename(
            style=filename_style,
            title=str(info_meta.get("title") or output_file.stem),
            platform=str(info_meta.get("extractor_key") or info_meta.get("extractor") or "media"),
            media_id=str(info_meta.get("id") or "media"),
            quality=quality,
            codec=codec,
            ext=ext,
            is_audio=is_audio,
        )
        renamed_path = output_dir / formatted_name
        if renamed_path != output_file:
            if renamed_path.exists():
                renamed_path.unlink()
            output_file.replace(renamed_path)
            output_file = renamed_path

    return output_file
