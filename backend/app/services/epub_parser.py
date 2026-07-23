from __future__ import annotations

import base64
import io
import posixpath
import re
import zipfile
from urllib.parse import unquote
from xml.etree import ElementTree as ET

from bs4 import BeautifulSoup
from charset_normalizer import from_bytes

CHAPTER_PATTERN = re.compile(
    r"(?im)^(?:\s*)(ch(?:apter)?\s*\d+(?:\s*[:.\-–—].*)?|chương\s*\d+(?:\s*[:.\-–—].*)?|"
    r"episode\s*\d+(?:\s*[:.\-–—].*)?|第\s*[0-9一二三四五六七八九十百千]+\s*[章話话回].*|"
    r"prologue\b.*|epilogue\b.*|lời\s+mở\s+đầu.*|lời\s+kết.*)$"
)

IMAGE_MIME_MAP = {
    ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".png": "image/png",
    ".gif": "image/gif", ".webp": "image/webp",
}
MAX_UNCOMPRESSED_EPUB_BYTES = 350 * 1024 * 1024


def _opf_path(z: zipfile.ZipFile) -> str | None:
    if "META-INF/container.xml" not in z.namelist():
        return next((name for name in z.namelist() if name.lower().endswith(".opf")), None)
    root = ET.fromstring(z.read("META-INF/container.xml"))
    ns = {"c": "urn:oasis:names:tc:opendocument:xmlns:container"}
    rootfile = root.find(".//c:rootfile", ns)
    return rootfile.get("full-path") if rootfile is not None else None


def _resolve_href(opf_path: str, href: str) -> str:
    return posixpath.normpath(posixpath.join(posixpath.dirname(opf_path), unquote(href))).lstrip("./")


def _normalize_text_key(value: str) -> str:
    return re.sub(r"\s+", " ", str(value or "")).strip().casefold()


def _looks_like_chapter_heading(value: str) -> bool:
    text = str(value or "").strip()
    if not text:
        return False
    return bool(
        re.match(
            r"^(?:chapter|chương|episode|part|phần)\s*(?:\d+|[ivxlcdm]+)?\b",
            text,
            re.IGNORECASE,
        )
        or re.match(
            r"^(?:prologue|epilogue|ngoại\s+truyện|mở\s+đầu|lời\s+mở\s+đầu|lời\s+kết)\b",
            text,
            re.IGNORECASE,
        )
        or re.match(r"^第\s*[0-9一二三四五六七八九十百千]+\s*[章話话回]", text)
    )


def _looks_like_file_or_book_label(value: str) -> bool:
    text = str(value or "").strip()
    return bool(
        re.search(r"\bepub\b", text, re.IGNORECASE)
        or re.search(r"\.(?:epub|html?|xhtml)$", text, re.IGNORECASE)
        or re.search(r"_\s*\[?epub\]?", text, re.IGNORECASE)
    )


def _remove_injected_leading_labels(lines: list[str], title_text: str) -> list[str]:
    """Remove invisible/file-title labels accidentally exposed by HTML parsing.

    Some EPUBs keep the book/file title in <title> and in a hidden body element.
    Ebook readers hide those nodes through CSS, but BeautifulSoup.get_text() used to
    expose them as one or two fake first lines before the real chapter heading.
    """
    cleaned = [line.strip() for line in lines if line.strip()]
    if len(cleaned) < 2:
        return cleaned

    first_key = _normalize_text_key(cleaned[0])
    title_key = _normalize_text_key(title_text)
    repeated = 1
    while repeated < len(cleaned) and _normalize_text_key(cleaned[repeated]) == first_key:
        repeated += 1

    next_line = cleaned[repeated] if repeated < len(cleaned) else ""
    matches_document_title = bool(title_key and first_key == title_key)

    # Only remove the leading label when a real chapter heading follows it.
    # This protects EPUBs whose visible chapter heading legitimately matches <title>.
    if _looks_like_chapter_heading(next_line) and (
        repeated >= 2
        or (matches_document_title and _looks_like_file_or_book_label(cleaned[0]))
    ):
        return cleaned[repeated:]

    return cleaned


def _extract_document(z: zipfile.ZipFile, filename: str) -> dict | None:
    try:
        soup = BeautifulSoup(z.read(filename), "html.parser")
    except Exception:
        return None

    # Read the document title separately, then extract text from <body> only.
    # Using soup.get_text() on the whole XHTML also reads <head><title>, which was
    # the main cause of fake book-name lines appearing at the start of every chapter.
    title_tag = soup.find("title")
    title_text = title_tag.get_text(" ", strip=True) if title_tag else ""
    body = soup.body or soup

    for tag in body.find_all(["script", "style", "nav", "noscript", "template", "svg"]):
        tag.decompose()

    # Remove elements that ebook readers normally hide but a plain HTML parser sees.
    for tag in list(body.find_all(True)):
        style = re.sub(r"\s+", "", str(tag.get("style", "")).casefold())
        classes = " ".join(tag.get("class", [])).casefold()
        hidden_by_attribute = tag.has_attr("hidden") or str(tag.get("aria-hidden", "")).casefold() == "true"
        hidden_by_style = "display:none" in style or "visibility:hidden" in style
        hidden_by_class = bool(re.search(r"(?:^|\s)(?:hidden|invisible|sr-only|visually-hidden)(?:\s|$)", classes))
        if hidden_by_attribute or hidden_by_style or hidden_by_class:
            tag.decompose()

    raw_text = body.get_text(separator="\n", strip=True)
    lines = raw_text.replace("\xa0", " ").splitlines()
    lines = _remove_injected_leading_labels(lines, title_text)
    text = "\n".join(lines)
    text = re.sub(r"\n{3,}", "\n\n", text).strip()
    if len(text) < 120:
        return None

    visible_heading = body.find(["h1", "h2", "h3"])
    chapter_heading = next((line for line in lines[:12] if _looks_like_chapter_heading(line)), "")
    title = (
        chapter_heading
        or (visible_heading.get_text(" ", strip=True) if visible_heading else "")
        or title_text
        or posixpath.basename(filename)
    )
    return {"title": title or posixpath.basename(filename), "text": text}


def load_epub_chapters(file_bytes: bytes) -> list[dict]:
    with zipfile.ZipFile(io.BytesIO(file_bytes)) as z:
        total_uncompressed = sum(info.file_size for info in z.infolist())
        if total_uncompressed > MAX_UNCOMPRESSED_EPUB_BYTES:
            raise ValueError("EPUB giải nén quá lớn, vượt giới hạn an toàn 350 MB.")

        names = set(z.namelist())
        ordered_files: list[str] = []
        opf_path = _opf_path(z)
        if opf_path and opf_path in names:
            root = ET.fromstring(z.read(opf_path))
            namespace = root.tag.split("}")[0].strip("{") if "}" in root.tag else "http://www.idpf.org/2007/opf"
            ns = {"opf": namespace}
            manifest = {
                item.get("id"): _resolve_href(opf_path, item.get("href", ""))
                for item in root.findall(".//opf:manifest/opf:item", ns)
                if item.get("id") and item.get("href")
            }
            for itemref in root.findall(".//opf:spine/opf:itemref", ns):
                filename = manifest.get(itemref.get("idref"))
                if filename and filename in names and filename.lower().endswith((".html", ".xhtml", ".htm")):
                    ordered_files.append(filename)

        if not ordered_files:
            ordered_files = [
                name for name in z.namelist()
                if name.lower().endswith((".html", ".xhtml", ".htm"))
                and "toc" not in posixpath.basename(name).lower()
                and "nav" not in posixpath.basename(name).lower()
            ]

        chapters: list[dict] = []
        seen_text: set[str] = set()
        for filename in ordered_files:
            chapter = _extract_document(z, filename)
            if not chapter:
                continue
            fingerprint = chapter["text"][:500]
            if fingerprint in seen_text:
                continue
            seen_text.add(fingerprint)
            chapters.append(chapter)
        return chapters


def load_txt_chapters(text: str) -> list[dict]:
    matches = list(CHAPTER_PATTERN.finditer(text))
    if len(matches) < 2:
        return [{"title": "Toàn bộ nội dung", "text": text.strip()}]

    chapters: list[dict] = []
    preface = text[:matches[0].start()].strip()
    if len(preface) > 200:
        chapters.append({"title": "Phần mở đầu", "text": preface})

    for index, match in enumerate(matches):
        start = match.start()
        end = matches[index + 1].start() if index + 1 < len(matches) else len(text)
        title = match.group(0).strip()
        body = text[start:end].strip()
        if body:
            chapters.append({"title": title, "text": body})
    return chapters


def extract_epub_cover(file_bytes: bytes) -> str | None:
    try:
        with zipfile.ZipFile(io.BytesIO(file_bytes)) as z:
            names = set(z.namelist())
            opf_path = _opf_path(z)
            cover_path = None

            if opf_path and opf_path in names:
                root = ET.fromstring(z.read(opf_path))
                namespace = root.tag.split("}")[0].strip("{") if "}" in root.tag else "http://www.idpf.org/2007/opf"
                ns = {"opf": namespace}
                cover_id = None
                for meta in root.findall(".//opf:metadata/opf:meta", ns):
                    if meta.get("name") == "cover":
                        cover_id = meta.get("content")
                        break
                for item in root.findall(".//opf:manifest/opf:item", ns):
                    if "cover-image" in item.get("properties", "") or item.get("id") == cover_id:
                        cover_path = _resolve_href(opf_path, item.get("href", ""))
                        break

            candidates = ([cover_path] if cover_path else []) + [name for name in names if "cover" in name.lower()]
            for name in candidates:
                if not name or name not in names:
                    continue
                extension = posixpath.splitext(name)[1].lower()
                mime = IMAGE_MIME_MAP.get(extension)
                if mime:
                    encoded = base64.b64encode(z.read(name)).decode("ascii")
                    return f"data:{mime};base64,{encoded}"
    except Exception as exc:
        print(f"[extract_epub_cover] {exc}")
    return None


def parse_uploaded_file(filename: str, file_bytes: bytes) -> dict:
    lower = filename.lower()
    if lower.endswith(".epub"):
        chapters = load_epub_chapters(file_bytes)
        cover = extract_epub_cover(file_bytes)
    elif lower.endswith(".txt"):
        best = from_bytes(file_bytes).best()
        text = str(best) if best else file_bytes.decode("utf-8", errors="replace")
        chapters = load_txt_chapters(text)
        cover = None
    else:
        raise ValueError("Chỉ hỗ trợ file .epub hoặc .txt.")
    return {"chapters": chapters, "cover_image": cover}
