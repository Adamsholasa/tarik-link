from __future__ import annotations

import asyncio
import ipaddress
import re
import socket
from dataclasses import dataclass
from pathlib import Path
from urllib.parse import unquote, urljoin, urlsplit

import httpx

from app.config import settings
from app.schemas import EngineType, MediaMode, MediaType

_MAX_URL_LENGTH = 2048
_MAX_HEAD_REDIRECTS = 3

_BLOCKED_HOSTNAMES = frozenset(
    {
        "localhost",
        "localhost.localdomain",
        "ip6-localhost",
        "ip6-loopback",
        "metadata",
        "metadata.google.internal",
        "metadata.goog",
    }
)

_BLOCKED_HOST_SUFFIXES = (
    ".localhost",
    ".local",
    ".internal",
    ".home.arpa",
    ".localdomain",
)

_EXTRA_BLOCKED_IPV4_NETWORKS = (
    ipaddress.ip_network("0.0.0.0/8"),
    ipaddress.ip_network("100.64.0.0/10"),
)

_DIRECT_FILE_EXTENSIONS = frozenset(
    {
        ".mp4",
        ".mkv",
        ".webm",
        ".mov",
        ".m4v",
        ".avi",
        ".mp3",
        ".m4a",
        ".wav",
        ".flac",
        ".ogg",
        ".opus",
        ".aac",
        ".pdf",
        ".zip",
        ".rar",
        ".7z",
        ".tar",
        ".gz",
        ".tgz",
        ".apk",
        ".png",
        ".jpg",
        ".jpeg",
        ".webp",
        ".gif",
        ".bmp",
        ".svg",
        ".doc",
        ".docx",
        ".xls",
        ".xlsx",
        ".ppt",
        ".pptx",
        ".csv",
        ".txt",
        ".json",
    }
)

_DIRECT_MIME_PREFIXES = (
    "video/",
    "audio/",
    "image/",
)

_DIRECT_MIME_EXACT = frozenset(
    {
        "application/pdf",
        "application/zip",
        "application/x-zip-compressed",
        "application/x-rar-compressed",
        "application/vnd.rar",
        "application/x-7z-compressed",
        "application/gzip",
        "application/x-tar",
        "application/octet-stream",
        "application/vnd.android.package-archive",
    }
)

_KNOWN_YTDLP_HOST_PATTERNS = (
    ("youtube.com", "YouTube"),
    ("youtu.be", "YouTube"),
    ("music.youtube.com", "YouTube Music"),
    ("tiktok.com", "TikTok"),
    ("instagram.com", "Instagram"),
    ("x.com", "X"),
    ("twitter.com", "X"),
    ("facebook.com", "Facebook"),
    ("fb.watch", "Facebook"),
    ("reddit.com", "Reddit"),
    ("redd.it", "Reddit"),
    ("vimeo.com", "Vimeo"),
    ("twitch.tv", "Twitch"),
    ("dailymotion.com", "Dailymotion"),
    ("soundcloud.com", "SoundCloud"),
    ("bilibili.com", "Bilibili"),
    ("threads.net", "Threads"),
)

_PLATFORM_OVERRIDES = (
    ("pinterest.", "Pinterest"),
    ("pin.it", "Pinterest"),
    ("imgur.com", "Imgur"),
    ("pixiv.net", "Pixiv"),
    ("deviantart.com", "DeviantArt"),
    ("flickr.com", "Flickr"),
    *_KNOWN_YTDLP_HOST_PATTERNS,
)

_NUMERIC_IPV4_RE = re.compile(r"^(?:0x[0-9a-f]+|[0-9]+)(?:\.(?:0x[0-9a-f]+|[0-9]+)){0,3}$", re.IGNORECASE)
_CONTENT_DISPOSITION_FILENAME_RE = re.compile(
    r'filename\*?=(?:UTF-8\'\')?"?([^";\r\n]+)"?',
    re.IGNORECASE,
)


class InvalidURLError(ValueError):
    """Raised when a URL fails scheme, syntax, or anti-SSRF checks."""


@dataclass(frozen=True)
class RouteDecision:
    url: str
    engine: EngineType
    media_type: MediaType
    platform: str
    content_type: str | None = None
    content_length: int | None = None
    filename: str | None = None


def _is_blocked_ip(ip_obj: ipaddress.IPv4Address | ipaddress.IPv6Address) -> bool:
    if isinstance(ip_obj, ipaddress.IPv6Address) and ip_obj.ipv4_mapped is not None:
        return _is_blocked_ip(ip_obj.ipv4_mapped)

    if (
        ip_obj.is_private
        or ip_obj.is_loopback
        or ip_obj.is_link_local
        or ip_obj.is_multicast
        or ip_obj.is_reserved
        or ip_obj.is_unspecified
    ):
        return True

    if isinstance(ip_obj, ipaddress.IPv4Address):
        return any(ip_obj in network for network in _EXTRA_BLOCKED_IPV4_NETWORKS)

    return False


def _parse_ip_literal(hostname: str) -> ipaddress.IPv4Address | ipaddress.IPv6Address | None:
    cleaned = hostname.strip("[]")
    try:
        return ipaddress.ip_address(cleaned)
    except ValueError:
        pass

    # Catch non-standard IPv4 forms such as integer (2130706433), hex (0x7f000001), or octal.
    if _NUMERIC_IPV4_RE.fullmatch(cleaned):
        try:
            packed = socket.inet_aton(cleaned)
            return ipaddress.IPv4Address(packed)
        except OSError:
            return None

    return None


def validate_public_url(raw_url: str, *, resolve_dns: bool = True) -> str:
    """Validate URL format and reject local/loopback/private/link-local targets (anti-SSRF)."""
    if not isinstance(raw_url, str):
        raise InvalidURLError("URL harus berupa teks.")

    url = raw_url.strip()
    if not url:
        raise InvalidURLError("URL tidak boleh kosong.")
    if len(url) > _MAX_URL_LENGTH:
        raise InvalidURLError("URL terlalu panjang.")
    if any(ch.isspace() or ord(ch) < 32 or ord(ch) == 127 for ch in url):
        raise InvalidURLError("URL mengandung karakter tidak valid.")

    try:
        parsed = urlsplit(url)
    except ValueError as exc:
        raise InvalidURLError("Format URL tidak valid.") from exc

    scheme = parsed.scheme.lower()
    if scheme not in ("http", "https"):
        raise InvalidURLError("Hanya skema http dan https yang diizinkan.")

    if parsed.username is not None or parsed.password is not None:
        raise InvalidURLError("URL dengan kredensial tersemat tidak diizinkan.")

    try:
        port = parsed.port
    except ValueError as exc:
        raise InvalidURLError("Port pada URL tidak valid.") from exc

    raw_host = parsed.hostname
    if not raw_host:
        raise InvalidURLError("URL harus memiliki host yang valid.")

    host = raw_host.lower().rstrip(".")
    if not host:
        raise InvalidURLError("Host pada URL tidak valid.")

    if host in _BLOCKED_HOSTNAMES or any(host.endswith(suffix) for suffix in _BLOCKED_HOST_SUFFIXES):
        raise InvalidURLError("Akses ke host lokal atau internal diblokir.")

    ip_literal = _parse_ip_literal(host)
    if ip_literal is not None:
        if _is_blocked_ip(ip_literal):
            raise InvalidURLError("Akses ke alamat IP lokal, loopback, atau privat diblokir.")
        return url

    if "." not in host:
        raise InvalidURLError("Host harus berupa domain publik yang valid.")

    if resolve_dns:
        target_port = port or (443 if scheme == "https" else 80)
        try:
            addr_info = socket.getaddrinfo(host, target_port, type=socket.SOCK_STREAM)
        except socket.gaierror as exc:
            raise InvalidURLError(f"Host '{host}' tidak dapat diresolusi.") from exc

        if not addr_info:
            raise InvalidURLError(f"Host '{host}' tidak memiliki alamat IP yang valid.")

        for entry in addr_info:
            sockaddr = entry[4]
            ip_str = sockaddr[0]
            try:
                resolved_ip = ipaddress.ip_address(ip_str)
            except ValueError as exc:
                raise InvalidURLError("Alamat IP hasil resolusi tidak valid.") from exc
            if _is_blocked_ip(resolved_ip):
                raise InvalidURLError("URL mengarah ke alamat IP lokal atau privat yang diblokir.")

    return url


async def validate_public_url_async(raw_url: str, *, resolve_dns: bool = True) -> str:
    return await asyncio.to_thread(validate_public_url, raw_url, resolve_dns=resolve_dns)


def _infer_platform(hostname: str) -> str:
    host = hostname.lower().rstrip(".")
    for pattern, label in _PLATFORM_OVERRIDES:
        if pattern.endswith("."):
            if pattern in host:
                return label
        elif host == pattern or host.endswith(f".{pattern}"):
            return label
    return host.removeprefix("www.")


def _is_known_ytdlp_host(hostname: str) -> bool:
    host = hostname.lower().rstrip(".")
    return any(
        host == domain or host.endswith(f".{domain}")
        for domain, _ in _KNOWN_YTDLP_HOST_PATTERNS
    )


def _has_direct_file_extension(url: str) -> bool:
    parsed = urlsplit(url)
    path = unquote(parsed.path)
    if not path or path.endswith("/"):
        return False
    suffix = Path(path).suffix.lower()
    return suffix in _DIRECT_FILE_EXTENSIONS


def _is_gallery_url(url: str) -> bool:
    parsed = urlsplit(url)
    host = (parsed.hostname or "").lower().rstrip(".")
    path = parsed.path.lower()

    if host == "pin.it" or "pinterest." in host:
        return True
    if (host == "instagram.com" or host.endswith(".instagram.com")) and "/p/" in path:
        return True
    if (host in ("x.com", "twitter.com") or host.endswith(".x.com") or host.endswith(".twitter.com")) and "/photo/" in path:
        return True
    if (host == "imgur.com" or host.endswith(".imgur.com")) and (path.startswith("/a/") or path.startswith("/gallery/")):
        return True
    if (host == "pixiv.net" or host.endswith(".pixiv.net")) and "/artworks/" in path:
        return True
    if (host == "deviantart.com" or host.endswith(".deviantart.com")) and "/art/" in path:
        return True
    if (host == "flickr.com" or host.endswith(".flickr.com")) and "/photos/" in path:
        return True
    return False


def _extract_filename_from_headers(headers: httpx.Headers, url: str) -> str | None:
    disposition = headers.get("content-disposition")
    if disposition:
        match = _CONTENT_DISPOSITION_FILENAME_RE.search(disposition)
        if match:
            return unquote(match.group(1).strip())
    path = unquote(urlsplit(url).path)
    name = Path(path).name
    return name or None


def _is_direct_content_type(content_type: str | None, content_disposition: str | None) -> bool:
    if content_disposition and "attachment" in content_disposition.lower():
        return True
    if not content_type:
        return False
    mime = content_type.split(";", 1)[0].strip().lower()
    if mime in ("text/html", "application/xhtml+xml"):
        return False
    if mime in _DIRECT_MIME_EXACT:
        return True
    return any(mime.startswith(prefix) for prefix in _DIRECT_MIME_PREFIXES)


async def _safe_head_probe(url: str, *, resolve_dns: bool = True) -> tuple[str, httpx.Headers] | None:
    """Issue a HEAD probe while validating every redirect target against SSRF."""
    current_url = url
    try:
        async with httpx.AsyncClient(
            timeout=settings.head_timeout_sec,
            follow_redirects=False,
            headers={"User-Agent": "UniversalLinkDownloader/1.0"},
        ) as client:
            for _ in range(_MAX_HEAD_REDIRECTS + 1):
                response = await client.head(current_url)
                if response.status_code in (301, 302, 303, 307, 308):
                    location = response.headers.get("location")
                    if not location:
                        return None
                    next_url = urljoin(current_url, location)
                    current_url = await validate_public_url_async(next_url, resolve_dns=resolve_dns)
                    continue
                if response.status_code < 400:
                    return current_url, response.headers
                return None
    except (httpx.HTTPError, InvalidURLError):
        return None
    return None


async def detect_route(
    raw_url: str,
    mode: MediaMode = "auto",
    *,
    resolve_dns: bool = True,
    probe_head: bool = True,
) -> RouteDecision:
    """Validate URL (anti-SSRF) and pick the right download engine."""
    clean_url = await validate_public_url_async(raw_url, resolve_dns=resolve_dns)
    parsed = urlsplit(clean_url)
    host = (parsed.hostname or "").lower().rstrip(".")
    platform = _infer_platform(host)

    if mode == "direct":
        return RouteDecision(url=clean_url, engine="direct", media_type="direct", platform=platform)
    if mode == "gallery":
        return RouteDecision(url=clean_url, engine="gallery", media_type="gallery", platform=platform)
    if mode == "audio":
        return RouteDecision(url=clean_url, engine="ytdlp", media_type="audio", platform=platform)
    if mode in ("video", "mute"):
        return RouteDecision(url=clean_url, engine="ytdlp", media_type="video", platform=platform)

    # Auto-detect order per PRD Section 7: direct -> gallery -> ytdlp.
    if _has_direct_file_extension(clean_url):
        filename = Path(unquote(parsed.path)).name or None
        return RouteDecision(
            url=clean_url,
            engine="direct",
            media_type="direct",
            platform=platform,
            filename=filename,
        )

    if _is_gallery_url(clean_url):
        return RouteDecision(url=clean_url, engine="gallery", media_type="gallery", platform=platform)

    if probe_head and not _is_known_ytdlp_host(host):
        probed = await _safe_head_probe(clean_url, resolve_dns=resolve_dns)
        if probed is not None:
            final_url, headers = probed
            content_type = headers.get("content-type")
            content_disposition = headers.get("content-disposition")
            if _is_direct_content_type(content_type, content_disposition):
                raw_len = headers.get("content-length")
                content_length = int(raw_len) if raw_len and raw_len.isdigit() else None
                return RouteDecision(
                    url=final_url,
                    engine="direct",
                    media_type="direct",
                    platform=_infer_platform(urlsplit(final_url).hostname or host),
                    content_type=content_type,
                    content_length=content_length,
                    filename=_extract_filename_from_headers(headers, final_url),
                )

    return RouteDecision(url=clean_url, engine="ytdlp", media_type="video", platform=platform)
