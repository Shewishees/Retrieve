"""FastAPI application entrypoint for PHM-DataWiki."""

from __future__ import annotations

import os
from contextlib import asynccontextmanager
from pathlib import Path

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles

from app.config import PREVIEWS_DIR, ensure_runtime_dirs
from app.db import init_db
from app.routers.datasets import router as datasets_router
from app.routers.ingest import router as ingest_router
from app.routers.settings import router as settings_router

STATIC_DIR = Path(__file__).resolve().parent / "static"


@asynccontextmanager
async def lifespan(_app: FastAPI):
    ensure_runtime_dirs()
    init_db()
    yield


def create_app() -> FastAPI:
    ensure_runtime_dirs()
    init_db()
    application = FastAPI(
        title="PHM-DataWiki",
        description="PHM 领域性能退化预测数据集知识库检索 Wiki",
        version="0.1.0",
        lifespan=lifespan,
    )
    origins = [origin.strip() for origin in os.getenv("FRONTEND_ORIGINS", "").split(",") if origin.strip()]
    if origins:
        application.add_middleware(
            CORSMiddleware,
            allow_origins=origins,
            allow_credentials=True,
            allow_methods=["*"],
            allow_headers=["*"],
        )
    application.include_router(datasets_router)
    application.include_router(ingest_router)
    application.include_router(settings_router)
    application.mount("/static", StaticFiles(directory=str(STATIC_DIR)), name="static")
    application.mount("/previews", StaticFiles(directory=str(PREVIEWS_DIR)), name="previews")

    @application.get("/api/health")
    def health():
        return {"status": "ok"}

    @application.get("/", include_in_schema=False)
    def index():
        return FileResponse(str(STATIC_DIR / "index.html"))

    return application


app = create_app()
