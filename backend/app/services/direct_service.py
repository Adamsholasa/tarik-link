from __future__ import annotations

import mimetypes
import re
import time
from collections.abc import Callable
from pathlib import Path
from urllib.parse import unquote, urljoin, urlsplit

import httpx

from app.config import settings
from app.schemas import FormatOption, InspectResponse
from app.services.url_router import InvalidURLError, validate_public_url_async
from app.utils.sanitize import format_filesize, sanitize_filename

_MAX_REDIRECTS = 5
_STREAM_CHUNK_SIZE = 64 * 1024
_USER_AGENT = "UniversalLinkDownloader/1.0"
_REDIRECT_CODES = frozenset({301, 302, 303, 307, 308})
_CONTENT_RANGE_TOTAL_RE = re.compile(r"/(\d+)$")
_DISPOSITION_UTF8_RE = re.compile(r"filename\*\s*=\s*UTF-8''([^;\r\n]+)", re.IGNORECASE)
_DISPOSITION_PLAIN_RE = re.compile(r'filename\s*=\s*"?([^";\r\n]+)"?', re.IGNORECASE)

ProgressCallback = Callable[[str, float, str | None], None]


class DirectServiceError(RuntimeError):
    """Raised when direct HTTP inspection or streaming download fails."""

    def __init__(self, message: str, *, status_code: int = 422) -> None:
        super().__init__(message)
        self.status_code = status_code


def _extract_filename(headers: httpx.Headers, url: str, content_type: str | None) -> str:
    disposition = headers.get("content-disposition")
    raw_name: str | None = None
    if disposition:
        utf8_match = _DISPOSITION_UTF8_RE.search(disposition)
        if utf8_match:
            raw_name = unquote(utf8_match.group(1).strip())
        else:
            plain_match = _DISPOSITION_PLAIN_RE.search(disposition)
            if plain_match:
                raw_name = unquote(plain_match.group(1).strip())

    if not raw_name:
        path = unquote(urlsplit(url).path)
        candidate = Path(path).name
        if candidate:
            raw_name = candidate

    safe_name = sanitize_filename(raw_name or "download", default="download")

    if not Path(safe_name).suffix and content_type:
        mime = content_type.split(";", 1)[0].strip().lower()
        guessed_ext = mimetypes.guess_extension(mime, strict=False)
        if guessed_ext and guessed_ext not in (".jpe", ".bin"):
            safe_name = sanitize_filename(f"{safe_name}{guessed_ext}")

    return safe_name


def _parse_content_length(headers: httpx.Headers) -> int | None:
    content_range = headers.get("content-range")
    if content_range:
        match = _CONTENT_RANGE_TOTAL_RE.search(content_range.strip())
        if match:
            total = int(match.group(1))
            if total >= 0:
                return total

    raw_length = headers.get("content-length")
    if raw_length and raw_length.strip().isdigit():
        return int(raw_length.strip())
    return None


def _format_speed(bytes_per_sec: float) -> str | None:
    if bytes_per_sec <= 0:
        return None
    if bytes_per_sec >= 1024 * 1024:
        return f"{bytes_per_sec / (1024 * 1024):.1f} MB/s"
    if bytes_per_sec >= 1024:
        return f"{bytes_per_sec / 1024:.0f} KB/s"
    return f"{int(bytes_per_sec)} B/s"


async def _resolve_redirects_and_request(
    client: httpx.AsyncClient,
    method: str,
    start_url: str,
    *,
    headers: dict[str, str] | None = None,
    resolve_dns: bool = True,
) -> tuple[str, httpx.Response]:
    """Send a non-streaming request while validating every redirect target against SSRF."""
    current_url = await validate_public_url_async(start_url, resolve_dns=resolve_dns)
    for _ in range(_MAX_REDIRECTS + 1):
        response = await client.request(method, current_url, headers=headers)
        if response.status_code in _REDIRECT_CODES:
            location = response.headers.get("location")
            if not location:
                raise DirectServiceError("Server mengembalikan redirect tanpa header Location.", status_code=502)
            next_url = urljoin(current_url, location)
            current_url = await validate_public_url_async(next_url, resolve_dns=resolve_dns)
            continue
        return current_url, response
    raise DirectServiceError("Terlalu banyak redirect saat mengakses tautan file.", status_code=502)


async def inspect_direct(
    url: str,
    *,
    max_file_mb: int | None = None,
    timeout_sec: int | None = None,
    resolve_dns: bool = True,
    transport: httpx.AsyncBaseTransport | None = None,
) -> InspectResponse:
    """Inspect a direct public file URL via HEAD (with lightweight Range GET fallback)."""
    limit_mb = max_file_mb or settings.max_file_mb
    limit_bytes = limit_mb * 1024 * 1024
    timeout = httpx.Timeout(timeout_sec or settings.head_timeout_sec)

    try:
        async with httpx.AsyncClient(
            timeout=timeout,
            follow_redirects=False,
            headers={"User-Agent": _USER_AGENT},
            transport=transport,
        ) as client:
            final_url, response = await _resolve_redirects_and_request(
                client,
                "HEAD",
                url,
                resolve_dns=resolve_dns,
            )

            # Some hosts reject HEAD with 403/405/501; fall back to a 1-byte Range GET.
            if response.status_code in (403, 405, 501):
                final_url, response = await _resolve_redirects_and_request(
                    client,
                    "GET",
                    final_url,
                    headers={"Range": "bytes=0-0"},
                    resolve_dns=resolve_dns,
                )

            if response.status_code >= 400:
                raise DirectServiceError(
                    f"File tidak dapat diakses (HTTP {response.status_code}).",
                    status_code=422 if response.status_code < 500 else 502,
                )

            headers = response.headers
    except InvalidURLError:
        raise
    except DirectServiceError:
        raise
    except httpx.TimeoutException as exc:
        raise DirectServiceError("Waktu pemeriksaan tautan file habis (timeout).", status_code=504) from exc
    except httpx.HTTPError as exc:
        raise DirectServiceError(f"Gagal menghubungi server file: {exc}", status_code=502) from exc

    content_type = headers.get("content-type")
    content_length = _parse_content_length(headers)
    if content_length is not None and content_length > limit_bytes:
        readable = format_filesize(content_length) or f"{content_length} B"
        raise DirectServiceError(
            f"Ukuran file ({readable}) melebihi batas maksimum {limit_mb} MB.",
            status_code=413,
        )

    filename = _extract_filename(headers, final_url, content_type)
    ext = Path(filename).suffix.lstrip(".").lower() or "bin"
    host = (urlsplit(final_url).hostname or "Direct Link").lower().removeprefix("www.")
    mime = (content_type or "").split(";", 1)[0].strip().lower()
    thumbnail = final_url if mime.startswith("image/") else None

    return InspectResponse(
        platform=host,
        title=filename,
        thumbnail=thumbnail,
        duration=None,
        type="direct",
        engine="direct",
        formats=[
            FormatOption(
                format_id="direct",
                label=f"File Asli ({ext.upper()})",
                ext=ext,
                filesize=content_length,
                type="direct",
            )
        ],
    )


async def download_direct(
    url: str,
    job_dir: Path,
    progress_cb: ProgressCallback | None = None,
    *,
    max_file_mb: int | None = None,
    timeout_sec: int | None = None,
    resolve_dns: bool = True,
    transport: httpx.AsyncBaseTransport | None = None,
) -> Path:
    """Stream-download a direct public file in chunks into job_dir with SSRF & size checks."""
    limit_mb = max_file_mb or settings.max_file_mb
    limit_bytes = limit_mb * 1024 * 1024
    total_timeout = float(timeout_sec or settings.download_timeout_sec)
    deadline = time.monotonic() + total_timeout

    job_dir.mkdir(parents=True, exist_ok=True)
    temp_path = job_dir / ".download.part"

    current_url = await validate_public_url_async(url, resolve_dns=resolve_dns)
    timeout = httpx.Timeout(connect=15.0, read=30.0, write=30.0, pool=15.0)

    try:
        async with httpx.AsyncClient(
            timeout=timeout,
            follow_redirects=False,
            headers={"User-Agent": _USER_AGENT},
            transport=transport,
        ) as client:
            for hop in range(_MAX_REDIRECTS + 1):
                if time.monotonic() >= deadline:
                    raise DirectServiceError("Unduhan file melebihi batas waktu (timeout).", status_code=504)

                async with client.stream("GET", current_url) as response:
                    if response.status_code in _REDIRECT_CODES:
                        location = response.headers.get("location")
                        if not location:
                            raise DirectServiceError(
                                "Server mengembalikan redirect tanpa header Location.",
                                status_code=502,
                            )
                        if hop == _MAX_REDIRECTS:
                            raise DirectServiceError(
                                "Terlalu banyak redirect saat mengunduh file.",
                                status_code=502,
                            )
                        next_url = urljoin(current_url, location)
                        current_url = await validate_public_url_async(next_url, resolve_dns=resolve_dns)
                        continue

                    if response.status_code >= 400:
                        raise DirectServiceError(
                            f"Gagal mengunduh file (HTTP {response.status_code}).",
                            status_code=422 if response.status_code < 500 else 502,
                        )

                    content_length = _parse_content_length(response.headers)
                    if content_length is not None and content_length > limit_bytes:
                        readable = format_filesize(content_length) or f"{content_length} B"
                        raise DirectServiceError(
                            f"Ukuran file ({readable}) melebihi batas maksimum {limit_mb} MB.",
                            status_code=413,
                        )

                    content_type = response.headers.get("content-type")
                    safe_filename = _extract_filename(response.headers, current_url, content_type)
                    bytes_written = 0
                    started_at = time.monotonic()
                    last_report_at = 0.0

                    if progress_cb:
                        progress_cb("downloading", 0.0, None)

                    with temp_path.open("wb") as handle:
                        async for chunk in response.aiter_bytes(chunk_size=_STREAM_CHUNK_SIZE):
                            if not chunk:
                                continue
                            if time.monotonic() >= deadline:
                                raise DirectServiceError(
                                    "Unduhan file melebihi batas waktu (timeout).",
                                    status_code=504,
                                )

                            bytes_written += len(chunk)
                            if bytes_written > limit_bytes:
                                raise DirectServiceError(
                                    f"Ukuran file melebihi batas maksimum {limit_mb} MB.",
                                    status_code=413,
                                )

                            handle.write(chunk)

                            now = time.monotonic()
                            if progress_cb and (now - last_report_at >= 0.2):
                                elapsed = max(0.001, now - started_at)
                                speed_str = _format_speed(bytes_written / elapsed)
                                if content_length and content_length > 0:
                                    pct = min(99.0, (bytes_written / content_length) * 100.0)
                                else:
                                    pct = 50.0
                                progress_cb("downloading", pct, speed_str)
                                last_report_at = now

                    if bytes_written == 0:
                        raise DirectServiceError("File yang diunduh kosong (0 byte).", status_code=422)

                    final_path = job_dir / safe_filename
                    if final_path.exists():
                        final_path.unlink()
                    temp_path.replace(final_path)

                    if progress_cb:
                        progress_cb("downloading", 99.0, None)
                    return final_path

            raise DirectServiceError("Terlalu banyak redirect saat mengunduh file.", status_code=502)
    except InvalidURLError:
        temp_path.unlink(missing_ok=True)
        raise
    except DirectServiceError:
        temp_path.unlink(missing_ok=True)
        raise
    except httpx.TimeoutException as exc:
        temp_path.unlink(missing_ok=True)
        raise DirectServiceError("Unduhan file melebihi batas waktu (timeout).", status_code=504) from exc
    except httpx.HTTPError as exc:
        temp_path.unlink(missing_ok=True)
        raise DirectServiceError(f"Kesalahan jaringan saat mengunduh file: {exc}", status_code=502) from exc
