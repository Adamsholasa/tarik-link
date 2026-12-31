from __future__ import annotations

import ipaddress
import math
import time
from collections import deque

from fastapi import HTTPException, Request

from app import config

_WINDOW_SECONDS = 60.0
_MAX_TRACKED_KEYS = 2048


def _valid_ip_or_none(raw: str) -> str | None:
    candidate = raw.strip()
    if not candidate:
        return None
    try:
        return str(ipaddress.ip_address(candidate))
    except ValueError:
        return None


def extract_client_ip(request: Request) -> str:
    """Resolve client IP from reverse proxy headers when enabled, falling back to socket peer."""
    if config.settings.trust_proxy_headers:
        cf_ip = request.headers.get("cf-connecting-ip")
        if cf_ip:
            valid = _valid_ip_or_none(cf_ip)
            if valid:
                return valid

        forwarded_for = request.headers.get("x-forwarded-for")
        if forwarded_for:
            first_hop = forwarded_for.split(",", 1)[0]
            valid = _valid_ip_or_none(first_hop)
            if valid:
                return valid

    if request.client and request.client.host:
        return request.client.host
    return "unknown"


class SlidingWindowRateLimiter:
    """Bounded in-memory per-IP sliding window limiter safe for single-process async workers."""

    def __init__(self, window_sec: float = _WINDOW_SECONDS) -> None:
        self._window_sec = window_sec
        self._buckets: dict[tuple[str, str], deque[float]] = {}

    def _prune(self, now: float) -> None:
        cutoff = now - self._window_sec
        expired_keys: list[tuple[str, str]] = []
        for key, timestamps in self._buckets.items():
            while timestamps and timestamps[0] <= cutoff:
                timestamps.popleft()
            if not timestamps:
                expired_keys.append(key)
        for key in expired_keys:
            del self._buckets[key]

        while len(self._buckets) >= _MAX_TRACKED_KEYS:
            oldest_key = next(iter(self._buckets))
            del self._buckets[oldest_key]

    def check(self, *, bucket_name: str, client_ip: str, limit_per_min: int) -> None:
        if limit_per_min <= 0:
            return

        now = time.monotonic()
        cutoff = now - self._window_sec
        key = (bucket_name, client_ip)

        if len(self._buckets) >= _MAX_TRACKED_KEYS and key not in self._buckets:
            self._prune(now)

        timestamps = self._buckets.get(key)
        if timestamps is None:
            timestamps = deque()
            self._buckets[key] = timestamps
        else:
            while timestamps and timestamps[0] <= cutoff:
                timestamps.popleft()

        if len(timestamps) >= limit_per_min:
            retry_after = max(1, int(math.ceil(self._window_sec - (now - timestamps[0]))))
            raise HTTPException(
                status_code=429,
                detail=(
                    f"Terlalu banyak permintaan {bucket_name} dari alamat IP ini "
                    f"(batas {limit_per_min}/menit). Coba lagi dalam {retry_after} detik."
                ),
                headers={"Retry-After": str(retry_after)},
            )

        timestamps.append(now)

    def reset(self) -> None:
        self._buckets.clear()


rate_limiter = SlidingWindowRateLimiter()


async def enforce_inspect_rate_limit(request: Request) -> None:
    rate_limiter.check(
        bucket_name="inspect",
        client_ip=extract_client_ip(request),
        limit_per_min=config.settings.rate_limit_inspect_per_min,
    )


async def enforce_download_rate_limit(request: Request) -> None:
    rate_limiter.check(
        bucket_name="download",
        client_ip=extract_client_ip(request),
        limit_per_min=config.settings.rate_limit_download_per_min,
    )
