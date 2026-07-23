"""Dịch batch nhỏ bằng structured output và giữ cấu trúc đoạn văn."""

from __future__ import annotations

import json
import re

from google.genai import types
from pydantic import BaseModel, Field

from app.services.rate_limiter import generate_with_fallback


class TranslationItem(BaseModel):
    id: int
    title: str = Field(
        description=(
            "Tên chương đã dịch sang tiếng Việt, không kèm tiền tố Chương/Chapter và không Markdown. "
            "Giữ nguyên tên riêng theo Translation Bible."
        ),
    )
    paragraphs: list[str] = Field(
        min_length=1,
        description=(
            "Các đoạn bản dịch tiếng Việt theo đúng thứ tự. "
            "Mỗi phần tử là một đoạn riêng, không chứa markdown hoặc lời bình."
        ),
    )


class TranslationOutput(BaseModel):
    translations: list[TranslationItem]




def _split_source_paragraphs(text: str) -> list[str]:
    """Chuẩn hóa văn bản nguồn thành các đoạn có thứ tự ổn định.

    Nội dung copy từ web thường chỉ có một dấu xuống dòng giữa các đoạn,
    vì vậy tách theo từng dòng không rỗng thay vì chỉ tách theo dòng trắng.
    """
    normalized = str(text or "").replace("\r\n", "\n").replace("\r", "\n")
    paragraphs = [re.sub(r"[ \t]+", " ", line).strip() for line in normalized.split("\n")]
    paragraphs = [paragraph for paragraph in paragraphs if paragraph]
    return paragraphs or [normalized.strip() or "(Nội dung trống)"]


def _build_chapter_input(chapter: dict) -> tuple[str, list[str]]:
    source_title = str(chapter.get("title", "") or "Không tiêu đề").strip()
    paragraphs = _split_source_paragraphs(chapter.get("text", ""))
    marked = "\n".join(
        f"[P{index:04d}] {paragraph}"
        for index, paragraph in enumerate(paragraphs, start=1)
    )
    return f"[CHAPTER_ID={chapter['id']}]\n[TITLE] {source_title}\n{marked}", paragraphs


def _clean_output_paragraphs(paragraphs: list[str]) -> list[str]:
    cleaned: list[str] = []
    for paragraph in paragraphs:
        # Mỗi phần tử JSON phải tương ứng 1 dòng/đoạn nguồn.
        # Nếu model lỡ chèn newline bên trong một phần tử, biến nó thành khoảng trắng
        # thay vì tách thêm đoạn mới, để tránh làm lệch cấu trúc nguồn.
        text = re.sub(r"\s*\r?\n+\s*", " ", str(paragraph or "")).strip()
        text = re.sub(r"[ \t]+", " ", text).strip()
        if text:
            cleaned.append(text)
    return cleaned


def _looks_like_dialogue_source(paragraph: str) -> bool:
    text = str(paragraph or "").strip()
    if not text:
        return False
    return bool(re.match(r"^[\"'‘’“”«»「『（(]", text))


def _already_has_dialogue_mark(text: str) -> bool:
    value = str(text or "").strip()
    if not value:
        return True
    return bool(re.match(r"^[\"'‘’“”«»「『（(\-–—]", value))


def _restore_dialogue_quotes(source_paragraphs: list[str], translated_paragraphs: list[str]) -> list[str]:
    """Bọc lại dấu thoại nếu nguồn là thoại có ngoặc kép mà model lỡ bỏ.

    Chỉ áp dụng khi số đoạn dịch khớp số đoạn nguồn để tránh bọc nhầm đoạn mô tả.
    """
    if len(source_paragraphs) != len(translated_paragraphs):
        return translated_paragraphs

    restored: list[str] = []
    for source, translated in zip(source_paragraphs, translated_paragraphs, strict=True):
        text = str(translated or "").strip()
        if _looks_like_dialogue_source(source) and text and not _already_has_dialogue_mark(text):
            terminal = "" if re.search(r"[.!?…。！？]$", text) else "."
            text = f'"{text}{terminal}"'
        restored.append(text)
    return restored


async def translate_batch(client, model_priority_list, chapters, prompt_context, glossary):
    chapter_blocks: list[str] = []
    source_paragraphs: dict[int, list[str]] = {}
    for chapter in chapters:
        block, paragraphs = _build_chapter_input(chapter)
        chapter_blocks.append(block)
        chapter_id = int(chapter["id"])
        source_paragraphs[chapter_id] = paragraphs

    input_content = "\n\n".join(chapter_blocks)
    requested_ids = set(source_paragraphs)

    system_instruction = f"""Bạn là dịch giả Light Novel chuyên nghiệp. Nhiệm vụ quan trọng nhất là DỊCH TRUNG THÀNH, không biên tập lại cấu trúc.

LUẬT BẢO TOÀN NỘI DUNG, ƯU TIÊN CAO NHẤT:
1. Dịch đầy đủ 100% nội dung nguồn. Không bỏ câu, không bỏ cụm từ, không bỏ tiếng cảm thán, không bỏ dấu câu.
2. Không tóm tắt, không diễn giải ngắn lại, không tự làm mượt bằng cách xóa chi tiết.
3. Không thêm lời bình, không thêm nội dung ngoài bản gốc, không viết Markdown.
4. Các quy tắc trong phần này cao hơn Translation Bible. Translation Bible chỉ dùng cho tên riêng, xưng hô và văn phong, không được làm mất nội dung.

QUY TẮC CẤU TRÚC BẮT BUỘC:
1. Dịch cả dòng [TITLE] sang tiếng Việt và đặt vào trường title.
2. Trường title chỉ chứa tên chương đã dịch, không thêm "Chương 1:", "Chapter 1:" hoặc Markdown.
3. Văn bản nguồn đã được đánh dấu [P0001], [P0002]... Mỗi nhãn là một dòng/đoạn nguồn riêng.
4. Mỗi [Pxxxx] PHẢI tạo đúng MỘT phần tử trong mảng paragraphs, đúng thứ tự. Không được gộp nhiều [Pxxxx] vào một đoạn, không được tách một [Pxxxx] thành nhiều đoạn.
5. Số phần tử paragraphs nên bằng đúng số nhãn [Pxxxx] trong chương.
6. Không chép các nhãn [Pxxxx], [TITLE], [CHAPTER_ID] hoặc tiêu đề kỹ thuật vào nội dung paragraphs.
7. Nếu một [Pxxxx] là tiêu đề chương, tên truyện, mục lục hoặc trùng hệt [TITLE], VẪN PHẢI dịch và giữ nó như một đoạn bình thường. Không được xem đó là dòng thừa.
8. Không tạo dòng trống rỗng. Không dùng ký tự xuống dòng bên trong từng phần tử paragraph.

QUY TẮC GIỮ DẤU VÀ LỜI THOẠI:
1. Nếu dòng nguồn có dấu ngoặc kép thoại như ", “, ”, ‘, ’, 「」, 『』 thì bản dịch cũng phải giữ dấu thoại tương ứng.
2. Không được biến lời thoại thành câu kể không dấu ngoặc.
3. Giữ các dấu như ..., —, -, !, ?, dấu ngoặc, tiếng ngập ngừng, tiếng kêu, tiếng thở dài nếu nguồn có.
4. Nếu một dòng nguồn chỉ là ký hiệu ngắt cảnh như ., ..., * * *, vẫn giữ một dạng ngắt cảnh tương ứng, không xóa.
5. Dịch tự nhiên sang tiếng Việt nhưng không làm mất cấu trúc câu gốc.

Áp dụng nhất quán Translation Bible bên dưới.

[TRANSLATION BIBLE]
{prompt_context or '(Chưa có. Dịch tự nhiên, nhất quán theo ngữ cảnh.)'}

[GLOSSARY]
{glossary or '(Chưa có.)'}
"""

    response, model_used = await generate_with_fallback(
        client=client,
        candidate_models=model_priority_list,
        prompt=(
            "Dịch các chương sau theo chế độ BẢO TOÀN 1:1. "
            "Mỗi id đầu vào phải xuất hiện đúng một lần trong mảng translations. "
            "Với mỗi chương, mỗi nhãn [Pxxxx] phải tương ứng đúng một phần tử paragraphs cùng thứ tự. "
            "Không bỏ dòng, kể cả dòng tiêu đề nằm trong [Pxxxx] hoặc trùng với [TITLE]. "
            "Không bỏ dấu ngoặc thoại, không gộp đoạn, không tách thêm đoạn.\n\n"
            f"{input_content}"
        ),
        label="Translate batch",
        max_retries_per_model=3,
        config=types.GenerateContentConfig(
            system_instruction=system_instruction,
            temperature=0.2,
            response_mime_type="application/json",
            response_schema=TranslationOutput,
        ),
    )

    try:
        if getattr(response, "parsed", None):
            parsed = response.parsed
            output = parsed if isinstance(parsed, TranslationOutput) else TranslationOutput.model_validate(parsed)
        else:
            output = TranslationOutput.model_validate(json.loads(response.text or "{}"))
    except Exception as exc:
        raise RuntimeError(f"Model {model_used} trả bản dịch không đúng cấu trúc: {exc}") from exc

    results: dict[str, str | None] = {}
    titles: dict[str, str | None] = {}
    for item in output.translations:
        if item.id not in requested_ids:
            continue
        translated_title = re.sub(
            r"^(?:chương|chapter)\s*(?:\d+|[ivxlcdm]+)?\s*[:.\-–—]?\s*",
            "",
            str(item.title or "").strip(),
            flags=re.IGNORECASE,
        ).strip()
        titles[str(item.id)] = translated_title or None

        paragraphs = _clean_output_paragraphs(item.paragraphs)
        paragraphs = _restore_dialogue_quotes(source_paragraphs.get(item.id, []), paragraphs)
        if paragraphs:
            # Chỉ dùng một newline giữa các đoạn để editor/Word không bị cách dòng bất thường.
            # Nếu cần khoảng cách đọc, để Word/CSS xử lý bằng paragraph spacing thay vì chèn dòng trống vào dữ liệu.
            results[str(item.id)] = "\n".join(paragraphs)

    # Title chỉ là metadata phụ. Không gọi thêm API để dịch lại title; phần thân mới là nguồn chuẩn.
    for chapter_id in requested_ids:
        results.setdefault(str(chapter_id), None)
        titles.setdefault(str(chapter_id), None)
    return results, titles, model_used
