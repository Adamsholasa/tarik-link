from __future__ import annotations

import re
import unicodedata
from pathlib import Path
from urllib.parse import quote

_FORBIDDEN_CHARS_RE = re.compile(r'[<>:"/\\|?*\x00-\x1f\x7f]')
_WHITESPACE_RE = re.compile(r"\s+")
_UNDERSCORE_RE = re.compile(r"_+")
_WINDOWS_RESERVED_NAMES = {
    "CON",
    "PRN",
    "AUX",
    "NUL",
    *(f"COM{i}" for i in range(1, 10)),
    *(f"LPT{i}" for i in range(1, 10)),
}


def sanitize_filename(
    filename: str,
    default: str = "download",
    max_length: int = 180,
) -> str:
    """Return a safe, cross-platform filename suitable for Content-Disposition."""
    if not filename:
        return default

    # Drop any directory components first.
    raw_name = filename.replace("\\", "/").split("/")[-1]
    normalized = unicodedata.normalize("NFC", raw_name)
    cleaned = _FORBIDDEN_CHARS_RE.sub("_", normalized)
    cleaned = _UNDERSCORE_RE.sub("_", cleaned)
    cleaned = _WHITESPACE_RE.sub(" ", cleaned).strip(" .")

    if not cleaned:
        return default

    path_obj = Path(cleaned)
    stem = path_obj.stem.strip(" .")
    suffix = path_obj.suffix.strip()

    # Keep only a safe extension (alphanumeric, <= 12 chars).
    if suffix and not re.fullmatch(r"\.[A-Za-z0-9]{1,12}", suffix):
        stem = cleaned
        suffix = ""

    if not stem:
        stem = default

    if stem.upper() in _WINDOWS_RESERVED_NAMES:
        stem = f"{stem}_file"

    max_stem_len = max(1, max_length - len(suffix))
    if len(stem) > max_stem_len:
        stem = stem[:max_stem_len].rstrip(" ._") or default

    return f"{stem}{suffix}"


def _ascii_fallback_filename(filename: str) -> str:
    ascii_only = (
        unicodedata.normalize("NFKD", filename)
        .encode("ascii", "ignore")
        .decode("ascii")
    )
    ascii_only = _FORBIDDEN_CHARS_RE.sub("_", ascii_only)
    ascii_only = ascii_only.replace('"', "_").replace(";", "_")
    ascii_only = _WHITESPACE_RE.sub(" ", ascii_only).strip(" .")
    return ascii_only or "download"


def build_content_disposition(filename: str) -> str:
    """Build an RFC 6266 / RFC 5987 safe Content-Disposition attachment header."""
    safe_name = sanitize_filename(filename)
    fallback = _ascii_fallback_filename(safe_name)
    utf8_encoded = quote(safe_name, safe="")
    return f'attachment; filename="{fallback}"; filename*=UTF-8\'\'{utf8_encoded}'


def format_filesize(num_bytes: int | None) -> str | None:
    """Format byte size into a compact human-readable label."""
    if num_bytes is None or num_bytes < 0:
        return None
    size = float(num_bytes)
    for unit in ("B", "KB", "MB", "GB"):
        if size < 1024.0 or unit == "GB":
            return f"{size:.1f} {unit}" if unit != "B" else f"{int(size)} B"
        size /= 1024.0
    return f"{size:.1f} GB"


def format_duration(seconds: float | None) -> str | None:
    """Format duration in seconds into MM:SS or HH:MM:SS."""
    if seconds is None or seconds < 0:
        return None
    total = int(round(seconds))
    hours, remainder = divmod(total, 3600)
    minutes, secs = divmod(remainder, 60)
    if hours > 0:
        return f"{hours}:{minutes:02d}:{secs:02d}"
    return f"{minutes}:{secs:02d}"
