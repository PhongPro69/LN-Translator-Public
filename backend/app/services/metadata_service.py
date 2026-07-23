from __future__ import annotations

import json

from google import genai
from google.genai import types
from pydantic import BaseModel, Field

from app.services.rate_limiter import generate_with_fallback


class StoryMetadata(BaseModel):
    title: str = ""
    author: str = ""
    language: str = ""
    genre: str = ""
    personality: str = ""
    setting: str = ""
    powerSystem: str = ""
    summary: str = Field(default="", description="Tóm tắt 3-4 câu, không bịa chi tiết ngoài văn bản.")


def build_metadata_prompt(sample_text: str) -> str:
    return f"""Phân tích đoạn mở đầu Light Novel dưới đây và trích xuất metadata.
Không đoán tên truyện hoặc tác giả nếu văn bản không nói rõ. Các trường còn lại phải ngắn gọn bằng tiếng Việt.

[VĂN BẢN MẪU]
{sample_text[:20000]}
"""


async def extract_story_metadata(sample_text: str, api_key: str, models: list[str] | None = None) -> dict:
    client = genai.Client(api_key=api_key)
    response, model_used = await generate_with_fallback(
        client=client,
        candidate_models=models or ["gemini-3.5-flash", "gemini-3.1-flash-lite"],
        prompt=build_metadata_prompt(sample_text),
        label="Metadata",
        max_retries_per_model=2,
        config=types.GenerateContentConfig(
            temperature=0.1,
            response_mime_type="application/json",
            response_schema=StoryMetadata,
        ),
    )
    if getattr(response, "parsed", None):
        parsed = response.parsed
        output = parsed if isinstance(parsed, StoryMetadata) else StoryMetadata.model_validate(parsed)
    else:
        output = StoryMetadata.model_validate(json.loads(response.text or "{}"))
    return {**output.model_dump(), "model_used": model_used}
