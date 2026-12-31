from __future__ import annotations

import os
import tempfile
from dataclasses import dataclass
from pathlib import Path

DEFAULT_ALLOWED_ORIGINS = (
    "http://localhost:5173",
    "http://127.0.0.1:5173",
    "http://localhost:4173",
    "http://127.0.0.1:4173",
)


def _default_temp_dir() -> str:
    if os.name == "nt":
        return str(Path(tempfile.gettempdir()) / "downloads")
    return "/tmp/downloads"


def _parse_int_env(name: str, default: int, minimum: int = 1) -> int:
    raw = os.getenv(name)
    if raw is None or not raw.strip():
        return default
    try:
        value = int(raw.strip())
    except ValueError:
        return default
    return max(minimum, value)


def _parse_origins(raw: str | None) -> list[str]:
    if raw is None or not raw.strip():
        return list(DEFAULT_ALLOWED_ORIGINS)
    origins = [item.strip().rstrip("/") for item in raw.split(",") if item.strip()]
    return origins or list(DEFAULT_ALLOWED_ORIGINS)


def _parse_bool_env(name: str, default: bool) -> bool:
    raw = os.getenv(name)
    if raw is None or not raw.strip():
        return default
    lowered = raw.strip().lower()
    if lowered in {"1", "true", "yes", "on"}:
        return True
    if lowered in {"0", "false", "no", "off"}:
        return False
    return default


@dataclass(frozen=True)
class Settings:
    temp_dir: Path
    max_file_mb: int
    job_ttl_sec: int
    allowed_origins: list[str]
    api_key: str | None
    ytdlp_cookies_file: Path | None
    rate_limit_inspect_per_min: int
    rate_limit_download_per_min: int
    trust_proxy_headers: bool
    inspect_timeout_sec: int
    download_timeout_sec: int
    head_timeout_sec: int
    cleanup_interval_sec: int

    @property
    def max_file_bytes(self) -> int:
        return self.max_file_mb * 1024 * 1024


def load_settings() -> Settings:
    raw_api_key = os.getenv("API_KEY", "").strip()
    raw_cookies = os.getenv("YTDLP_COOKIES_FILE", "").strip()
    temp_dir_raw = os.getenv("TEMP_DIR", "").strip() or _default_temp_dir()
    return Settings(
        temp_dir=Path(temp_dir_raw),
        max_file_mb=_parse_int_env("MAX_FILE_MB", default=500, minimum=1),
        job_ttl_sec=_parse_int_env("JOB_TTL_SEC", default=600, minimum=30),
        allowed_origins=_parse_origins(os.getenv("ALLOWED_ORIGINS")),
        api_key=raw_api_key or None,
        ytdlp_cookies_file=Path(raw_cookies) if raw_cookies else None,
        rate_limit_inspect_per_min=_parse_int_env("RATE_LIMIT_INSPECT_PER_MIN", default=20, minimum=0),
        rate_limit_download_per_min=_parse_int_env("RATE_LIMIT_DOWNLOAD_PER_MIN", default=10, minimum=0),
        trust_proxy_headers=_parse_bool_env("TRUST_PROXY_HEADERS", default=True),
        inspect_timeout_sec=_parse_int_env("INSPECT_TIMEOUT_SEC", default=45, minimum=5),
        download_timeout_sec=_parse_int_env("DOWNLOAD_TIMEOUT_SEC", default=300, minimum=15),
        head_timeout_sec=_parse_int_env("HEAD_TIMEOUT_SEC", default=10, minimum=2),
        cleanup_interval_sec=_parse_int_env("CLEANUP_INTERVAL_SEC", default=60, minimum=5),
    )


settings = load_settings()
