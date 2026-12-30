from __future__ import annotations

import secrets
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

from fastapi import Depends, FastAPI, Header, HTTPException
from fastapi.middleware.cors import CORSMiddleware

from app import config
from app.routers import downloader, health
from app.services.job_manager import job_manager


async def verify_api_key(
    x_api_key: str | None = Header(default=None, alias="X-API-Key"),
) -> None:
    expected = config.settings.api_key
    if not expected:
        return
    if not x_api_key or not secrets.compare_digest(x_api_key, expected):
        raise HTTPException(status_code=401, detail="Header X-API-Key tidak valid atau tidak disertakan.")


@asynccontextmanager
async def lifespan(_app: FastAPI) -> AsyncIterator[None]:
    await job_manager.startup()
    try:
        yield
    finally:
        await job_manager.shutdown()


def create_app() -> FastAPI:
    app = FastAPI(
        title="Universal Link Downloader API",
        version="0.1.0",
        lifespan=lifespan,
    )

    app.add_middleware(
        CORSMiddleware,
        allow_origins=config.settings.allowed_origins,
        allow_credentials=False,
        allow_methods=["GET", "POST", "OPTIONS"],
        allow_headers=["Content-Type", "X-API-Key"],
        expose_headers=["Content-Disposition", "Content-Length"],
    )

    app.include_router(health.router)
    app.include_router(downloader.router, dependencies=[Depends(verify_api_key)])
    return app


app = create_app()
