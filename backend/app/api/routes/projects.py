from fastapi import APIRouter, File, HTTPException, UploadFile

from app.services.epub_parser import parse_uploaded_file

router = APIRouter()
MAX_UPLOAD_BYTES = 100 * 1024 * 1024


@router.post("/upload")
async def upload_project(file: UploadFile = File(...)):
    filename = file.filename or ""
    if not filename.lower().endswith((".epub", ".txt")):
        raise HTTPException(status_code=400, detail="Chỉ hỗ trợ file EPUB hoặc TXT.")

    content = await file.read(MAX_UPLOAD_BYTES + 1)
    if not content:
        raise HTTPException(status_code=400, detail="File rỗng, thử tải lại file khác.")
    if len(content) > MAX_UPLOAD_BYTES:
        raise HTTPException(status_code=413, detail="File vượt giới hạn 100 MB.")

    try:
        result = parse_uploaded_file(filename, content)
    except Exception as exc:
        raise HTTPException(status_code=400, detail=f"Không đọc được file: {exc}") from exc

    if not result["chapters"]:
        raise HTTPException(status_code=400, detail="Không tìm thấy nội dung chương trong file này.")

    return {"filename": filename, "chapters": result["chapters"], "cover_image": result["cover_image"]}
