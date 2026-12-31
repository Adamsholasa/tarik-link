from __future__ import annotations


def map_extractor_error(stderr_text: str, fallback: str) -> str:
    """Translate common extractor failures into clear Indonesian user-facing messages."""
    lower = stderr_text.lower()

    if (
        "http error 429" in lower
        or "too many requests" in lower
        or "rate limit" in lower
        or "ratelimit" in lower
    ):
        return (
            "Server sumber membatasi permintaan sementara (HTTP 429 Too Many Requests). "
            "Coba lagi beberapa menit lagi, atau gunakan server dengan YTDLP_COOKIES_FILE."
        )

    if (
        "sign in to confirm you" in lower
        or "not a bot" in lower
        or "confirm your age" in lower
        or "use --cookies" in lower
        or "cookies-from-browser" in lower
    ):
        return (
            "Platform meminta verifikasi anti-bot atau login untuk IP server ini. "
            "Coba lagi nanti atau aktifkan YTDLP_COOKIES_FILE di server."
        )

    if (
        "login required" in lower
        or "this video is private" in lower
        or "private video" in lower
        or "only available for registered" in lower
        or "members-only" in lower
        or "sign in to view" in lower
        or "account is private" in lower
    ):
        return "Konten ini bersifat privat atau memerlukan login sehingga tidak dapat diunduh."

    if (
        "not available in your country" in lower
        or "geo-restricted" in lower
        or "blocked it in your country" in lower
    ):
        return "Konten ini dibatasi wilayah (geo-blocked) dari lokasi server."

    if (
        "video unavailable" in lower
        or "has been removed" in lower
        or "http error 404" in lower
        or "404 not found" in lower
    ):
        return "Media tidak ditemukan, sudah dihapus, atau tidak tersedia secara publik."

    lines = [line.strip() for line in stderr_text.splitlines() if line.strip()]
    for line in reversed(lines):
        if "ERROR:" in line:
            return line.split("ERROR:", 1)[1].strip()
        if "error" in line.lower():
            return line
    return lines[-1] if lines else fallback
