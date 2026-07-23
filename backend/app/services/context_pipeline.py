"""Pipeline tạo Translation Bible chi tiết: trích xuất theo chunk, hợp nhất phân tầng và xuất Master Bible.

Bản này không bắt model trả JSON ở pha merge để tránh lỗi JSON từ các model Flash/Lite
khi nội dung Bible dài và chứa nhiều dấu ngoặc/ký tự xuống dòng.
"""

from __future__ import annotations

import asyncio
import json
import re
from typing import Callable

from google import genai
from google.genai import types
from pydantic import BaseModel, Field

from app.services.rate_limiter import generate_with_fallback


CHUNK_SIZE = 45_000
DEFAULT_MODELS = ["gemini-3.5-flash", "gemini-3.1-flash-lite"]
THINKING_BUDGET = 8192
MERGE_GROUP_SIZE = 16


BASE_RULES = """
[BASE_RULES — QUY TẮC CỐT LÕI DỊCH THUẬT]
1. DỊCH TỰ NHIÊN NHƯ LIGHT NOVEL TIẾNG VIỆT: mượt, có nhịp văn, không word-by-word.
2. BẢO TOÀN NỘI DUNG: không tóm tắt, không bỏ câu, không bỏ tiếng cảm thán, không bỏ dấu thoại.
3. XƯNG HÔ & KÍNH NGỮ: suy luận theo quan hệ, tuổi/vị thế, sắc thái thân-mật/xa-cách và giữ nhất quán; ghi rõ mốc đổi quan hệ nếu có.
4. TÊN RIÊNG: một tên chỉ có một cách viết chuẩn; không tự ý Hán Việt hóa tên phương Tây/Hàn/Nhật/Anh nếu không có lý do.
5. THUẬT NGỮ HỆ THỐNG / KỸ NĂNG / VẬT PHẨM: nếu là thuật ngữ game, skill, item, title hoặc class, ghi quy tắc giữ nguyên/dịch chuẩn thật rõ.
6. CẢNH GIỚI / CẤP BẬC: liệt kê đúng thứ tự thấp đến cao theo logic nội tại.
7. KHÔNG BỊA SPOILER: chỉ ghi dữ liệu xuất hiện trong văn bản được cung cấp; nếu suy luận thì phải ghi là suy luận.
"""


class BibleOutput(BaseModel):
    translation_prompt: str = Field(
        description=(
            "MASTER BIBLE chi tiết bằng tiếng Việt, dạng Markdown, có đủ mục: tổng quan, văn phong, "
            "golden rules, hồ sơ nhân vật, ma trận quan hệ/xưng hô, hệ thống, thuật ngữ, địa danh, "
            "hướng dẫn dịch theo ngữ cảnh, checklist lỗi cần tránh. Không viết sơ sài."
        ),
    )
    glossary: str = Field(
        description=(
            "Từ điển chuẩn hóa theo nhóm, dễ sửa tay. Mỗi dòng dạng 'Tên gốc -> Tên dịch/giữ nguyên | ghi chú'. "
            "Bao gồm nhân vật, alias, địa danh, tổ chức, hệ thống, skill, item, danh hiệu, chủng tộc nếu có."
        ),
    )


def build_extraction_prompt(chunk_text: str, chunk_index: int, total_chunks: int) -> str:
    return f"""
{BASE_RULES}

[NHIỆM VỤ — PHA TRÍCH XUẤT CHI TIẾT]
Đây là chunk {chunk_index}/{total_chunks} của một bộ truyện. KHÔNG dịch toàn bộ truyện.
Hãy trích xuất dữ liệu để tạo Translation Bible. Chỉ ghi thông tin thật sự xuất hiện hoặc có thể suy luận mạnh từ chunk này.
Không copy dài nội dung truyện; chỉ ghi bằng chứng/ngữ cảnh cực ngắn khi cần.

Yêu cầu xuất theo đúng các mục sau, càng cụ thể càng tốt nhưng không bịa:

## 1. Tổng quan chunk
- POV/ngôi kể, bối cảnh, tông giọng, thể loại/trope xuất hiện.
- Các quy ước văn phong cần giữ.

## 2. Nhân vật / alias / vai trò
Với mỗi nhân vật quan trọng xuất hiện:
- Tên gốc, cách viết chuẩn, alias/danh hiệu.
- Giới tính nếu rõ, vai trò, tính cách, năng lực, phe phái.
- Cách nhân vật nói chuyện: lạnh lùng, lễ phép, cộc, trêu chọc, yandere, v.v.

## 3. Xưng hô và quan hệ
Lập bảng ngắn:
| Người nói | Đối tượng | Nên xưng/gọi tiếng Việt | Sắc thái | Bằng chứng/ngữ cảnh |
Ghi cả các kính ngữ như Sir, Senior, President, Master, Lady, Lord nếu có.

## 4. Hệ thống / cấp bậc / sức mạnh
- Cấp độ, class, title, skill, trait, spell, item, stat, monster, realm.
- Thứ tự cấp bậc nếu có.
- Quy tắc nên giữ nguyên tiếng Anh hay dịch sang tiếng Việt.

## 5. Địa danh / tổ chức / chủng tộc
- Học viện, vương quốc, đế quốc, nhà thờ, guild, tộc, phe phái.
- Tên gốc -> tên chuẩn/giữ nguyên.

## 6. Thuật ngữ bắt buộc đưa vào glossary
Mỗi dòng: Tên gốc -> Tên chuẩn | ghi chú ngắn.

## 7. Cảnh báo dịch thuật
- Dễ nhầm xưng hô, tên, danh hiệu, thuật ngữ.
- Cụm từ không nên dịch máy móc.
- Quy tắc giữ dấu thoại/cảm thán/ngắt cảnh nếu chunk có.

[VĂN BẢN]
{chunk_text}
"""


def _join_chunks_for_prompt(extracted_chunks: list[str]) -> str:
    return "\n\n---\n\n".join(
        f"[KẾT QUẢ CHUNK {index + 1}]\n{content}" for index, content in enumerate(extracted_chunks)
    )


def build_merge_prompt(extracted_chunks: list[str], *, partial: bool = False, group_label: str = "") -> str:
    joined = _join_chunks_for_prompt(extracted_chunks)
    scope = "BẢN BIBLE TRUNG GIAN" if partial else "MASTER BIBLE CUỐI CÙNG"
    label = f" ({group_label})" if group_label else ""
    return f"""
{BASE_RULES}

[NHIỆM VỤ — TỔNG BIÊN TẬP {scope}{label}]
Hợp nhất dữ liệu thô dưới đây thành một Translation Bible chi tiết, giống tài liệu làm việc của dịch giả.
Loại trùng lặp, giải quyết mâu thuẫn bằng bằng chứng/ngữ cảnh, KHÔNG bịa thêm thông tin.
Nếu có mâu thuẫn, chọn phương án xuất hiện nhiều hơn hoặc ghi chú "cần kiểm tra".

YÊU CẦU CHO PHẦN TRANSLATION_PROMPT:
Viết bằng Markdown, tiếng Việt, chi tiết nhưng không lan man. BẮT BUỘC có các mục:

# 📖 KINH THÁNH DỊCH THUẬT / MASTER BIBLE

## I. TỔNG QUAN & VĂN PHONG
- Tên truyện nếu suy ra được; nếu không rõ thì ghi "chưa xác định".
- Thể loại, bối cảnh, POV, tông giọng.
- Quy tắc văn phong: dịch tự nhiên, không word-by-word, nhưng không bỏ nội dung.

## II. GOLDEN RULES — QUY TẮC CỐT LÕI
- Bảo toàn nội dung, dấu thoại, cảm thán, thứ tự đoạn.
- Quy tắc giữ nguyên/dịch tên riêng, skill, item, class, địa danh.
- Quy tắc tránh Hán Việt hóa sai.

## III. HỒ SƠ NHÂN VẬT & MA TRẬN QUAN HỆ
Với mỗi nhân vật quan trọng: tên, alias/danh hiệu, vai trò, tính cách, năng lực, cách nói.
Thêm bảng quan hệ/xưng hô:
| Người nói | Đối tượng | Xưng hô nên dùng | Cách gọi | Ghi chú |

## IV. HỆ THỐNG, CẤP BẬC & SỨC MẠNH
- Mana/Level/Skill/Trait/Class/Title/Rank/Realm nếu có.
- Thứ tự cấp bậc từ thấp đến cao nếu có.
- Quy tắc dịch thông báo hệ thống.

## V. THUẬT NGỮ, KỸ NĂNG, VẬT PHẨM, ĐỊA DANH
Chia nhóm rõ: Skills/Spells, Items/Equipment, Monsters/Entities, Places/Organizations, System terms.
Ghi rõ mục nào giữ nguyên tiếng Anh, mục nào dịch chuẩn.

## VI. HƯỚNG DẪN DỊCH THEO NGỮ CẢNH
- Hội thoại đời thường.
- Chiến đấu.
- Hệ thống game.
- Tình cảm/harem/18+ nếu có.
- Độc thoại nội tâm.

## VII. CHECKLIST TRƯỚC KHI XUẤT BẢN DỊCH
- Không bỏ dấu thoại.
- Không đổi xưng hô lung tung.
- Không đổi tên skill/item.
- Không bỏ câu/cắt đoạn.

YÊU CẦU CHO PHẦN GLOSSARY:
Không viết một cục sơ sài. Chia nhóm và mỗi dòng theo dạng:
Tên gốc -> Tên dịch chuẩn/giữ nguyên | loại | ghi chú ngắn
Ví dụ:
Isaac -> Isaac | Nhân vật | MC, giữ nguyên tên.
Ice Sovereign -> Ice Sovereign/Băng Vương | Danh hiệu | chọn một quy ước và ghi rõ.

ĐỘ CHI TIẾT:
- Ưu tiên đầy đủ hơn ngắn gọn.
- Không nén thành vài dòng.
- Nếu nhiều nhân vật/thuật ngữ, hãy ghi nhiều mục.
- Tuy nhiên không copy nguyên văn truyện dài.


ĐỊNH DẠNG XUẤT BẮT BUỘC:
KHÔNG xuất JSON. KHÔNG bọc trong ```markdown. KHÔNG thêm lời dẫn ngoài 2 khối bên dưới.
Bắt đầu và kết thúc đúng bằng các marker sau:

<<<TRANSLATION_PROMPT>>>
[Viết toàn bộ Master Bible ở đây]
<<<END_TRANSLATION_PROMPT>>>

<<<GLOSSARY>>>
[Viết toàn bộ glossary ở đây]
<<<END_GLOSSARY>>>

[DỮ LIỆU THÔ]
{joined}
"""


def select_chapters_for_analysis(chapter_texts: list[str], mode: str = "full", sample_size: int = 50) -> str:
    cleaned = [text.strip() for text in chapter_texts if text and text.strip()]
    total = len(cleaned)
    if mode == "full" or total <= sample_size * 3:
        return "\n\n".join(f"[CHƯƠNG {i + 1}]\n{text}" for i, text in enumerate(cleaned))

    first_part = cleaned[:sample_size]
    mid_start = max(sample_size, total // 2 - sample_size // 2)
    mid_part = cleaned[mid_start:mid_start + sample_size]
    last_part = cleaned[-sample_size:]

    def label_block(label: str, start_index: int, texts: list[str]) -> str:
        body = "\n\n".join(f"[CHƯƠNG {start_index + i + 1}]\n{text}" for i, text in enumerate(texts))
        return f"=== {label} ({start_index + 1}-{start_index + len(texts)}) ===\n{body}"

    return "\n\n".join([
        label_block("ĐẦU TRUYỆN", 0, first_part),
        label_block("GIỮA TRUYỆN", mid_start, mid_part),
        label_block("CUỐI TRUYỆN", total - len(last_part), last_part),
    ])


def chunk_text(full_text: str, chunk_size: int = CHUNK_SIZE) -> list[str]:
    if not full_text.strip():
        return []
    if len(full_text) <= chunk_size:
        return [full_text.strip()]

    chunks: list[str] = []
    start = 0
    while start < len(full_text):
        end = min(start + chunk_size, len(full_text))
        if end < len(full_text):
            boundary = full_text.rfind("\n", start + chunk_size // 2, end)
            if boundary > start:
                end = boundary
        piece = full_text[start:end].strip()
        if piece:
            chunks.append(piece)
        start = max(end, start + 1)
    return chunks


async def run_extraction_phase(
    client: genai.Client,
    chunks: list[str],
    candidate_models: list[str],
    on_progress: Callable[[int, int], None] | None = None,
) -> tuple[list[str], set[str]]:
    total = len(chunks)
    completed = 0
    lock = asyncio.Lock()
    used_models: set[str] = set()

    async def extract_one(index: int, chunk: str) -> str:
        nonlocal completed
        response, model_used = await generate_with_fallback(
            client=client,
            candidate_models=candidate_models,
            prompt=build_extraction_prompt(chunk, index + 1, total),
            label=f"Bible extract {index + 1}/{total}",
            max_retries_per_model=2,
            config=types.GenerateContentConfig(
                temperature=0.1,
                max_output_tokens=8192,
            ),
        )
        async with lock:
            used_models.add(model_used)
            completed += 1
            if on_progress:
                on_progress(completed, total)
        return response.text or ""

    # Semaphore trong rate_limiter vẫn kiểm soát số call thật; gather giúp progress không bị tuần tự cứng.
    results = await asyncio.gather(*(extract_one(i, chunk) for i, chunk in enumerate(chunks)))
    return list(results), used_models


def _clean_model_text(text: str) -> str:
    """Dọn output model để parser dễ đọc hơn."""
    raw = (text or "").strip()
    raw = re.sub(r"^```(?:json|markdown|md|text)?\s*", "", raw, flags=re.IGNORECASE)
    raw = re.sub(r"\s*```$", "", raw)
    return raw.strip()


def _split_marked_bible(text: str) -> tuple[str, str] | None:
    """Tách Bible theo marker. Trả None nếu thiếu marker."""
    raw = _clean_model_text(text)
    prompt_match = re.search(
        r"<<<TRANSLATION_PROMPT>>>(.*?)<<<END_TRANSLATION_PROMPT>>>",
        raw,
        flags=re.DOTALL | re.IGNORECASE,
    )
    glossary_match = re.search(
        r"<<<GLOSSARY>>>(.*?)<<<END_GLOSSARY>>>",
        raw,
        flags=re.DOTALL | re.IGNORECASE,
    )
    if not prompt_match or not glossary_match:
        return None
    prompt = prompt_match.group(1).strip()
    glossary = glossary_match.group(1).strip()
    if not prompt or not glossary:
        return None
    return prompt, glossary


def _parse_loose_json_bible(text: str) -> tuple[str, str] | None:
    """Fallback cho output kiểu JSON bị lỗi xuống dòng trong string."""
    raw = _clean_model_text(text)
    try:
        data = json.loads(raw)
        output = BibleOutput.model_validate(data)
        return output.translation_prompt.strip(), output.glossary.strip()
    except Exception:
        pass

    # Gemini đôi khi xuất JSON không escape newline, ví dụ:
    # {"translation_prompt": "# Title
    # ...", "glossary": "..."}
    prompt_match = re.search(
        r'"translation_prompt"\s*:\s*"(.*?)"\s*,\s*"glossary"\s*:',
        raw,
        flags=re.DOTALL,
    )
    glossary_match = re.search(
        r'"glossary"\s*:\s*"(.*?)"\s*}\s*$',
        raw,
        flags=re.DOTALL,
    )
    if prompt_match and glossary_match:
        prompt = prompt_match.group(1).strip()
        glossary = glossary_match.group(1).strip()
        prompt = prompt.replace('\\n', '\n').replace('\\"', '"')
        glossary = glossary.replace('\\n', '\n').replace('\\"', '"')
        if prompt and glossary:
            return prompt, glossary
    return None


async def _merge_once(
    client: genai.Client,
    extracted_chunks: list[str],
    candidate_models: list[str],
    *,
    partial: bool = False,
    group_label: str = "",
) -> tuple[str, str, str]:
    response, model_used = await generate_with_fallback(
        client=client,
        candidate_models=candidate_models,
        prompt=build_merge_prompt(extracted_chunks, partial=partial, group_label=group_label),
        label=f"Bible merge{' partial ' + group_label if partial else ''}",
        max_retries_per_model=3,
        config=types.GenerateContentConfig(
            temperature=0.08,
            thinking_config=types.ThinkingConfig(thinking_budget=THINKING_BUDGET),
            max_output_tokens=24576,
        ),
    )

    text = response.text or ""
    parsed = _split_marked_bible(text) or _parse_loose_json_bible(text)
    if not parsed:
        preview = _clean_model_text(text)[:500].replace("\n", " ")
        raise RuntimeError(
            f"Model {model_used} trả Translation Bible không đúng format marker. "
            f"Preview: {preview}"
        )

    prompt, glossary = parsed
    return prompt.strip(), glossary.strip(), model_used


async def run_merge_phase(
    client: genai.Client,
    extracted_chunks: list[str],
    candidate_models: list[str],
) -> tuple[str, str, str]:
    """Hợp nhất Bible. Với truyện dài, merge phân tầng để không bị model nén sơ sài."""
    if len(extracted_chunks) <= MERGE_GROUP_SIZE:
        return await _merge_once(client, extracted_chunks, candidate_models)

    partial_outputs: list[str] = []
    used_models: list[str] = []
    for group_index, start in enumerate(range(0, len(extracted_chunks), MERGE_GROUP_SIZE), start=1):
        group = extracted_chunks[start:start + MERGE_GROUP_SIZE]
        prompt, glossary, model_used = await _merge_once(
            client,
            group,
            candidate_models,
            partial=True,
            group_label=f"{group_index}",
        )
        used_models.append(model_used)
        partial_outputs.append(
            f"[BIBLE TRUNG GIAN {group_index}]\n"
            f"## translation_prompt\n{prompt}\n\n"
            f"## glossary\n{glossary}"
        )

    final_prompt, final_glossary, final_model = await _merge_once(
        client,
        partial_outputs,
        candidate_models,
        partial=False,
    )
    used_models.append(final_model)
    return final_prompt, final_glossary, " + ".join(dict.fromkeys(used_models))


async def generate_translation_bible(
    chapter_texts: list[str],
    api_key: str,
    mode: str = "full",
    sample_size: int = 50,
    candidate_models: list[str] | None = None,
    on_progress=None,
    on_stage=None,
) -> dict:
    models = list(dict.fromkeys(candidate_models or DEFAULT_MODELS))
    full_text = select_chapters_for_analysis(chapter_texts, mode, sample_size)
    chunks = chunk_text(full_text)
    if not chunks:
        raise ValueError("Không có nội dung chương để phân tích.")

    client = genai.Client(api_key=api_key)
    if on_stage:
        on_stage("extracting", len(chunks))

    extracted, extract_models = await run_extraction_phase(client, chunks, models, on_progress)

    if on_stage:
        on_stage("merging", len(chunks))

    prompt, glossary, merge_model = await run_merge_phase(client, extracted, models)
    return {
        "prompt": prompt,
        "glossary": glossary,
        "chunk_count": len(chunks),
        "extract_models": sorted(extract_models),
        "merge_model": merge_model,
    }
