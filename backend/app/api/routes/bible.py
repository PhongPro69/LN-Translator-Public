"""Background job endpoints cho Translation Bible."""

from __future__ import annotations

import asyncio
import os
import time
import uuid

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, Field

from app.services.context_pipeline import generate_translation_bible

router = APIRouter()
_jobs: dict[str, dict] = {}
_JOB_TTL_SECONDS = 60 * 60 * 6


class BibleRequest(BaseModel):
    chapters: list[str]
    mode: str = "full"
    sample_size: int = Field(default=50, ge=5, le=100)
    models: list[str] = Field(default_factory=lambda: ["gemini-3.5-flash", "gemini-3.1-flash-lite"])
    api_key: str | None = None


def _cleanup_jobs() -> None:
    now = time.time()
    expired = [job_id for job_id, job in _jobs.items() if now - job.get("updated_at", now) > _JOB_TTL_SECONDS]
    for job_id in expired:
        _jobs.pop(job_id, None)


async def _run_job(job_id: str, payload: BibleRequest, api_key: str) -> None:
    def touch() -> None:
        _jobs[job_id]["updated_at"] = time.time()

    def on_stage(stage: str, total_chunks: int) -> None:
        _jobs[job_id]["stage"] = stage
        _jobs[job_id]["progress"]["total"] = total_chunks
        if stage == "merging":
            _jobs[job_id]["progress"]["done"] = total_chunks
        touch()

    def on_progress(done: int, total: int) -> None:
        _jobs[job_id]["progress"] = {"done": done, "total": total}
        touch()

    try:
        result = await generate_translation_bible(
            chapter_texts=payload.chapters,
            api_key=api_key,
            mode=payload.mode,
            sample_size=payload.sample_size,
            candidate_models=payload.models,
            on_progress=on_progress,
            on_stage=on_stage,
        )
        _jobs[job_id].update(status="done", result=result, updated_at=time.time())
    except asyncio.CancelledError:
        _jobs[job_id].update(status="cancelled", error="Đã hủy phân tích.", updated_at=time.time())
        raise
    except Exception as exc:
        _jobs[job_id].update(status="error", error=str(exc), updated_at=time.time())


@router.post("/generate/start")
async def start_generate(payload: BibleRequest):
    _cleanup_jobs()
    api_key = payload.api_key or os.environ.get("GEMINI_API_KEY")
    if not api_key:
        raise HTTPException(status_code=400, detail="Thiếu API key. Hãy tạo backend/.env từ .env.example.")
    if not any(chapter.strip() for chapter in payload.chapters):
        raise HTTPException(status_code=400, detail="Danh sách chương trống.")

    job_id = str(uuid.uuid4())
    _jobs[job_id] = {
        "status": "running",
        "stage": "extracting",
        "progress": {"done": 0, "total": 0},
        "result": None,
        "error": None,
        "created_at": time.time(),
        "updated_at": time.time(),
        "task": None,
    }
    task = asyncio.create_task(_run_job(job_id, payload, api_key))
    _jobs[job_id]["task"] = task
    return {"job_id": job_id}


@router.get("/generate/status/{job_id}")
async def get_status(job_id: str):
    _cleanup_jobs()
    job = _jobs.get(job_id)
    if not job:
        raise HTTPException(status_code=404, detail="Không tìm thấy job này, có thể backend đã restart.")
    return {key: value for key, value in job.items() if key != "task"}


@router.post("/generate/cancel/{job_id}")
async def cancel_job(job_id: str):
    job = _jobs.get(job_id)
    if not job:
        raise HTTPException(status_code=404, detail="Không tìm thấy job.")
    task = job.get("task")
    if task and not task.done():
        task.cancel()
    job.update(status="cancelled", error="Đã hủy phân tích.", updated_at=time.time())
    return {"status": "cancelled"}
