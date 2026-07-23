import os
from fastapi import APIRouter, HTTPException
from pydantic import BaseModel
from google import genai

from app.services.translation_service import translate_batch

router = APIRouter()


class ChapterInput(BaseModel):
    id: int
    title: str = ""
    text: str


class TranslateRequest(BaseModel):
    chapters: list[ChapterInput]
    prompt_context: str = ""       # nội dung ô "Prompt dịch"
    glossary: str = ""              # nội dung ô "Từ điển"
    models: list[str] = ["gemini-3.5-flash"]   # danh sách model theo thứ tự ưu tiên (từ tab Cấu hình AI)
    api_key: str | None = None


@router.post("/batch")
async def translate_chapters(payload: TranslateRequest):
    api_key = payload.api_key or os.environ.get("GEMINI_API_KEY")
    if not api_key:
        raise HTTPException(status_code=400, detail="Thiếu API key.")
    if not payload.chapters:
        raise HTTPException(status_code=400, detail="Danh sách chương trống.")
    if not payload.models:
        raise HTTPException(status_code=400, detail="Chưa chọn model nào ở tab Cấu hình AI.")

    client = genai.Client(api_key=api_key)

    try:
        results, titles, model_used = await translate_batch(
            client=client,
            model_priority_list=payload.models,
            chapters=[c.model_dump() for c in payload.chapters],
            prompt_context=payload.prompt_context,
            glossary=payload.glossary,
        )
    except Exception as e:
        raise HTTPException(status_code=502, detail=f"Lỗi dịch thuật: {str(e)}")

    return {"results": results, "titles": titles, "model_used": model_used}
