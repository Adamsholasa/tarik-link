from __future__ import annotations

import asyncio
import json
import shutil
import sys
import time
import zipfile
from collections.abc import Callable
from pathlib import Path
from typing import Any
from urllib.parse import urlsplit

from app import config
from app.config import settings
from app.schemas import FilenameStyle, FormatOption, InspectResponse, PickerItem
from app.services.url_router import InvalidURLError, validate_public_url
from app.utils.errors import map_extractor_error
from app.utils.sanitize import format_output_filename, sanitize_filename

_IGNORED_EXTENSIONS = frozenset({".part", ".tmp", ".temp", ".ytdl"})
_IMAGE_EXTENSIONS = frozenset({"jpg", "jpeg", "png", "webp", "gif", "bmp"})
_VIDEO_EXTENSIONS = frozenset({"mp4", "webm", "mov", "mkv", "m4v"})
_AUDIO_EXTENSIONS = frozenset({"mp3", "m4a", "opus", "ogg", "wav", "aac"})
_MAX_INSPECT_ITEMS = 50
_MAX_DOWNLOAD_ITEMS = 100

ProgressCallback = Callable[[str, float, str | None], None]


class GalleryServiceError(RuntimeError):
    """Raised when gallery-dl inspection or download fails."""

    def __init__(self, message: str, *, status_code: int = 422) -> None:
        super().__init__(message)
        self.status_code = status_code


def _gallery_dl_base_cmd() -> list[str]:
    binary = shutil.which("gallery-dl")
    if binary:
        return [binary]
    return [sys.executable, "-m", "gallery_dl"]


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


def _extract_error_message(stderr_text: str, fallback: str) -> str:
    return map_extractor_error(stderr_text, fallback)


def _normalize_platform(category: str | None, url: str) -> str:
    mapping = {
        "instagram": "Instagram",
        "pinterest": "Pinterest",
        "twitter": "X",
        "x": "X",
        "imgur": "Imgur",
        "pixiv": "Pixiv",
        "deviantart": "DeviantArt",
        "flickr": "Flickr",
        "reddit": "Reddit",
    }
    if category:
        lower = category.strip().lower()
        if lower in mapping:
            return mapping[lower]
        return category.strip().title()
    host = (urlsplit(url).hostname or "Gallery").lower().removeprefix("www.")
    return host


def _parse_gallery_json(stdout_text: str) -> tuple[dict[str, Any], list[tuple[str, dict[str, Any]]]]:
    """Parse `gallery-dl --dump-json` output into (post_meta, [(media_url, item_meta), ...])."""
    post_meta: dict[str, Any] = {}
    items: list[tuple[str, dict[str, Any]]] = []

    stripped = stdout_text.strip()
    if not stripped:
        return post_meta, items

    records: list[Any] = []
    try:
        parsed = json.loads(stripped)
        if isinstance(parsed, list):
            records = parsed
        elif isinstance(parsed, dict):
            records = [parsed]
    except json.JSONDecodeError:
        for line in stripped.splitlines():
            candidate = line.strip()
            if not candidate:
                continue
            try:
                records.append(json.loads(candidate))
            except json.JSONDecodeError:
                continue

    for entry in records:
        if isinstance(entry, list) and len(entry) >= 2:
            code = entry[0]
            if code == 2 and isinstance(entry[1], dict):
                post_meta.update(entry[1])
            elif code == 3 and isinstance(entry[1], str):
                item_meta = entry[2] if len(entry) >= 3 and isinstance(entry[2], dict) else {}
                items.append((entry[1], item_meta))
        elif isinstance(entry, dict):
            if not post_meta:
                post_meta.update(entry)
            media_url = entry.get("url")
            if isinstance(media_url, str):
                items.append((media_url, entry))

    return post_meta, items


def _pick_gallery_title(post_meta: dict[str, Any], items: list[tuple[str, dict[str, Any]]], platform: str) -> str:
    merged = dict(post_meta)
    if items:
        merged = {**items[0][1], **merged}

    for key in ("title", "description", "content", "caption", "post_title", "filename"):
        value = merged.get(key)
        if isinstance(value, str):
            clean = " ".join(value.split()).strip()
            if clean:
                return clean[:120]

    username = merged.get("username") or merged.get("author")
    if isinstance(username, dict):
        username = username.get("name") or username.get("nick")
    if isinstance(username, str) and username.strip():
        return f"Galeri {platform} oleh {username.strip()}"

    return f"Galeri {platform}"


def _pick_thumbnail(items: list[tuple[str, dict[str, Any]]], post_meta: dict[str, Any]) -> str | None:
    for media_url, item_meta in items:
        thumb = item_meta.get("thumbnail")
        if isinstance(thumb, str) and thumb.startswith(("http://", "https://")):
            return thumb
        ext = str(item_meta.get("extension") or Path(urlsplit(media_url).path).suffix.lstrip(".")).lower()
        if ext in _IMAGE_EXTENSIONS and media_url.startswith(("http://", "https://")):
            return media_url

    thumb_meta = post_meta.get("thumbnail")
    if isinstance(thumb_meta, str) and thumb_meta.startswith(("http://", "https://")):
        return thumb_meta
    return None


def _safe_public_url_or_none(raw_url: Any) -> str | None:
    if not isinstance(raw_url, str) or not raw_url.strip():
        return None
    try:
        return validate_public_url(raw_url, resolve_dns=False)
    except InvalidURLError:
        return None


def _build_picker_payload(
    items: list[tuple[str, dict[str, Any]]],
    post_meta: dict[str, Any],
    platform: str,
    title: str,
) -> tuple[list[PickerItem], str | None, str | None]:
    picker_items: list[PickerItem] = []
    picker_audio_url: str | None = None
    picker_audio_filename: str | None = None

    post_audio = (
        post_meta.get("audio_url")
        or post_meta.get("audio")
        or (post_meta.get("music") or {}).get("play_url")
        if isinstance(post_meta.get("music"), dict)
        else post_meta.get("audio_url") or post_meta.get("audio")
    )
    safe_post_audio = _safe_public_url_or_none(post_audio)
    if safe_post_audio:
        picker_audio_url = safe_post_audio
        picker_audio_filename = sanitize_filename(f"{title}_audio.mp3", default="audio.mp3")

    visual_idx = 0
    for media_url, item_meta in items:
        safe_url = _safe_public_url_or_none(media_url)
        if not safe_url:
            continue

        raw_ext = item_meta.get("extension") or Path(urlsplit(safe_url).path).suffix.lstrip(".")
        ext = str(raw_ext).strip().lower() if isinstance(raw_ext, str) and raw_ext.strip() else "jpg"

        if ext in _AUDIO_EXTENSIONS:
            if picker_audio_url is None:
                picker_audio_url = safe_url
                picker_audio_filename = sanitize_filename(f"{title}_audio.{ext}", default=f"audio.{ext}")
            continue

        visual_idx += 1
        item_type = "video" if ext in _VIDEO_EXTENSIONS else "photo"
        raw_thumb = item_meta.get("thumbnail")
        safe_thumb = _safe_public_url_or_none(raw_thumb) or (safe_url if item_type == "photo" else None)
        item_filename = sanitize_filename(
            f"{platform}_{visual_idx:02d}.{ext}",
            default=f"media_{visual_idx:02d}.{ext}",
        )
        picker_items.append(
            PickerItem(
                index=visual_idx,
                type=item_type,
                url=safe_url,
                thumb=safe_thumb,
                filename=item_filename,
            )
        )

    return picker_items, picker_audio_url, picker_audio_filename


async def inspect_gallery(url: str, *, timeout_sec: int | None = None) -> InspectResponse:
    """Inspect a gallery/carousel post using `gallery-dl --dump-json` via list-arg subprocess exec."""
    cmd = [
        *_gallery_dl_base_cmd(),
        *_resolve_cookies_args(),
        "--dump-json",
        "--range",
        f"1-{_MAX_INSPECT_ITEMS}",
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
        raise GalleryServiceError("gallery-dl tidak ditemukan di server.", status_code=503) from exc

    try:
        stdout_bytes, stderr_bytes = await asyncio.wait_for(
            proc.communicate(),
            timeout=timeout_sec or settings.inspect_timeout_sec,
        )
    except asyncio.TimeoutError as exc:
        await _terminate_process(proc)
        raise GalleryServiceError("Waktu analisis galeri habis (timeout).", status_code=504) from exc
    except asyncio.CancelledError:
        await _terminate_process(proc)
        raise

    stdout_text = stdout_bytes.decode("utf-8", errors="replace")
    stderr_text = stderr_bytes.decode("utf-8", errors="replace")

    if proc.returncode != 0 and not stdout_text.strip():
        detail = _extract_error_message(stderr_text, "Gagal menganalisis tautan galeri.")
        raise GalleryServiceError(detail, status_code=422)

    post_meta, items = _parse_gallery_json(stdout_text)
    if not items and not post_meta:
        detail = _extract_error_message(stderr_text, "Tidak ada item media ditemukan pada galeri tersebut.")
        raise GalleryServiceError(detail, status_code=422)

    category = post_meta.get("category") or (items[0][1].get("category") if items else None)
    platform = _normalize_platform(str(category) if category else None, url)
    title = _pick_gallery_title(post_meta, items, platform)
    thumbnail = _pick_thumbnail(items, post_meta)
    picker_items, picker_audio_url, picker_audio_filename = _build_picker_payload(
        items,
        post_meta,
        platform.lower(),
        title,
    )
    item_count = len(picker_items) or len(items)

    if item_count > 1:
        formats = [
            FormatOption(
                format_id="gallery_zip",
                label=f"Unduh Semua ({item_count} item, ZIP)",
                ext="zip",
                type="gallery",
            )
        ]
    else:
        ext = "jpg"
        if picker_items:
            ext = Path(picker_items[0].filename).suffix.lstrip(".") or "jpg"
        elif items:
            raw_ext = items[0][1].get("extension") or Path(urlsplit(items[0][0]).path).suffix.lstrip(".")
            if isinstance(raw_ext, str) and raw_ext.strip():
                ext = raw_ext.strip().lower()
        formats = [
            FormatOption(
                format_id="gallery_single",
                label=f"Media Asli ({ext.upper()})",
                ext=ext,
                type="gallery",
            )
        ]

    return InspectResponse(
        platform=platform,
        title=title,
        thumbnail=thumbnail,
        duration=None,
        type="gallery",
        engine="gallery",
        formats=formats,
        picker_items=picker_items,
        picker_audio_url=picker_audio_url,
        picker_audio_filename=picker_audio_filename,
    )


def _collect_safe_files(raw_dir: Path) -> list[Path]:
    raw_resolved = raw_dir.resolve()
    files: list[Path] = []
    if not raw_resolved.exists():
        return files
    for item in sorted(raw_resolved.rglob("*")):
        if item.is_symlink() or not item.is_file():
            continue
        if item.suffix.lower() in _IGNORED_EXTENSIONS:
            continue
        resolved = item.resolve()
        if raw_resolved not in resolved.parents:
            continue
        files.append(resolved)
    return files


def _directory_total_bytes(raw_dir: Path) -> int:
    total = 0
    for file_path in _collect_safe_files(raw_dir):
        try:
            total += file_path.stat().st_size
        except OSError:
            continue
    return total


def finalize_gallery_output(
    raw_dir: Path,
    job_dir: Path,
    *,
    archive_base_name: str = "gallery",
    max_file_bytes: int | None = None,
) -> Path:
    """Return single downloaded file directly, or bundle >1 files into a safe flat ZIP and remove raw_dir."""
    limit_bytes = max_file_bytes or settings.max_file_bytes
    files = _collect_safe_files(raw_dir)
    if not files:
        shutil.rmtree(raw_dir, ignore_errors=True)
        raise GalleryServiceError(
            "Tidak ada file media yang berhasil diunduh dari tautan galeri.",
            status_code=422,
        )

    total_size = sum(path.stat().st_size for path in files)
    if total_size > limit_bytes:
        shutil.rmtree(raw_dir, ignore_errors=True)
        limit_mb = max(1, limit_bytes // (1024 * 1024))
        raise GalleryServiceError(
            f"Total ukuran media galeri melebihi batas maksimum {limit_mb} MB.",
            status_code=413,
        )

    if len(files) == 1:
        single = files[0]
        safe_name = sanitize_filename(single.name, default="gallery_item")
        target = job_dir / safe_name
        if target.exists():
            target.unlink()
        shutil.move(str(single), str(target))
        shutil.rmtree(raw_dir, ignore_errors=True)
        return target

    safe_zip_name = sanitize_filename(f"{archive_base_name}.zip", default="gallery.zip")
    if not safe_zip_name.lower().endswith(".zip"):
        safe_zip_name = f"{safe_zip_name}.zip"
    zip_path = job_dir / safe_zip_name

    used_names: set[str] = set()
    with zipfile.ZipFile(zip_path, mode="w", compression=zipfile.ZIP_DEFLATED) as archive:
        for index, file_path in enumerate(files, start=1):
            base_entry = sanitize_filename(file_path.name, default=f"media_{index:02d}")
            arcname = base_entry
            if arcname.lower() in used_names:
                stem = Path(base_entry).stem
                suffix = Path(base_entry).suffix
                arcname = sanitize_filename(f"{index:02d}_{stem}{suffix}")
            used_names.add(arcname.lower())
            archive.write(file_path, arcname=arcname)

    shutil.rmtree(raw_dir, ignore_errors=True)

    if zip_path.stat().st_size > limit_bytes:
        zip_path.unlink(missing_ok=True)
        limit_mb = max(1, limit_bytes // (1024 * 1024))
        raise GalleryServiceError(
            f"Ukuran arsip ZIP galeri melebihi batas maksimum {limit_mb} MB.",
            status_code=413,
        )

    return zip_path


async def download_gallery(
    url: str,
    job_dir: Path,
    progress_cb: ProgressCallback | None = None,
    *,
    filename_style: FilenameStyle = "pretty",
    max_file_mb: int | None = None,
    timeout_sec: int | None = None,
) -> Path:
    """Download gallery media using `gallery-dl` via list-arg subprocess exec and zip if multi-file."""
    limit_mb = max_file_mb or settings.max_file_mb
    limit_bytes = limit_mb * 1024 * 1024
    raw_dir = job_dir / "_gallery_raw"
    raw_dir.mkdir(parents=True, exist_ok=True)

    cmd = [
        *_gallery_dl_base_cmd(),
        *_resolve_cookies_args(),
        "--directory",
        str(raw_dir),
        "--no-mtime",
        "--range",
        f"1-{_MAX_DOWNLOAD_ITEMS}",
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
        shutil.rmtree(raw_dir, ignore_errors=True)
        raise GalleryServiceError("gallery-dl tidak ditemukan di server.", status_code=503) from exc

    stderr_chunks: list[str] = []
    size_exceeded = False
    downloaded_count = 0

    async def _read_stdout() -> None:
        nonlocal size_exceeded, downloaded_count
        assert proc.stdout is not None
        while True:
            raw_line = await proc.stdout.readline()
            if not raw_line:
                break
            line = raw_line.decode("utf-8", errors="replace").strip()
            if not line:
                continue
            downloaded_count += 1
            if _directory_total_bytes(raw_dir) > limit_bytes:
                size_exceeded = True
                await _terminate_process(proc)
                break
            if progress_cb:
                # Smooth bounded progress indicator when total count is unknown upfront.
                pct = min(85.0, 10.0 + downloaded_count * 12.0)
                progress_cb("downloading", pct, f"{downloaded_count} item")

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

    deadline = time.monotonic() + float(timeout_sec or settings.download_timeout_sec)
    if progress_cb:
        progress_cb("downloading", 5.0, None)

    try:
        await asyncio.wait_for(
            asyncio.gather(_read_stdout(), _read_stderr(), proc.wait()),
            timeout=max(1.0, deadline - time.monotonic()),
        )
    except asyncio.TimeoutError as exc:
        await _terminate_process(proc)
        shutil.rmtree(raw_dir, ignore_errors=True)
        raise GalleryServiceError("Unduhan galeri melebihi batas waktu (timeout).", status_code=504) from exc
    except asyncio.CancelledError:
        await _terminate_process(proc)
        shutil.rmtree(raw_dir, ignore_errors=True)
        raise

    if size_exceeded:
        shutil.rmtree(raw_dir, ignore_errors=True)
        raise GalleryServiceError(
            f"Total ukuran media galeri melebihi batas maksimum {limit_mb} MB.",
            status_code=413,
        )

    if proc.returncode != 0 and not _collect_safe_files(raw_dir):
        shutil.rmtree(raw_dir, ignore_errors=True)
        detail = _extract_error_message("".join(stderr_chunks), "Gagal mengunduh media galeri.")
        raise GalleryServiceError(detail, status_code=422)

    if progress_cb:
        progress_cb("processing", 92.0, None)

    host = (urlsplit(url).hostname or "gallery").lower().removeprefix("www.")
    archive_base = format_output_filename(
        style=filename_style,
        title=f"{host} gallery",
        platform=host,
        quality="gallery",
        ext="zip",
    ).removesuffix(".zip")
    return finalize_gallery_output(
        raw_dir,
        job_dir,
        archive_base_name=archive_base,
        max_file_bytes=limit_bytes,
    )
