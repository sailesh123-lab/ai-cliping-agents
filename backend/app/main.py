"""AI Clip Studio — FastAPI application entry point."""

from __future__ import annotations

from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.api.routes import router
from app.config import settings
from app.database.connection import init_db


@asynccontextmanager
async def lifespan(_app: FastAPI):
    settings.storage_dir
    init_db()
    yield


app = FastAPI(
    title=settings.app_name,
    description="Modular local AI video processing API (Faster-Whisper, PySceneDetect, Ollama Qwen 2.5, FFmpeg, SQLite + Supabase).",
    version="1.0.0",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(router, prefix="/api")


@app.get("/")
def root():
    return {"name": settings.app_name, "docs": "/docs", "health": "/api/health"}
