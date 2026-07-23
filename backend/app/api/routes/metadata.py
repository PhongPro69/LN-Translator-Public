import os

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, Field

from app.services.metadata_service import extract_story_metadata

router = APIRouter()


class MetadataRequest(BaseModel):
    sample_text: str
    models: list[str] = Field(default_factory=lambda: ["gemini-3.5-flash", "gemini-3.1-flash-lite"])
    api_key: str | None = None


@router.post("/extract")
async def extract_metadata(payload: MetadataRequest):
    api_key = payload.api_key or os.environ.get("GEMINI_API_KEY")
    if not api_key:
        raise HTTPException(status_code=400, detail="Thiếu API key.")
    if len(payload.sample_text.strip()) < 100:
        raise HTTPException(status_code=400, detail="Văn bản mẫu quá ngắn để phân tích.")
    try:
        return await extract_story_metadata(payload.sample_text, api_key, payload.models)
    except Exception as exc:
        raise HTTPException(status_code=502, detail=f"Lỗi phân tích metadata: {exc}") from exc
