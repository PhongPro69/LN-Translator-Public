from dotenv import load_dotenv

load_dotenv()

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.api.routes.bible import router as bible_router
from app.api.routes.metadata import router as metadata_router
from app.api.routes.projects import router as projects_router
from app.api.routes.translate import router as translate_router

app = FastAPI(
    title="LN Translator API",
    description="Backend API for EPUB/TXT parsing, Translation Bible generation and Gemini-powered translation.",
    version="1.0.0",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "http://localhost:5173",
        "http://127.0.0.1:5173",
    ],
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(bible_router, prefix="/bible", tags=["bible"])
app.include_router(projects_router, prefix="/projects", tags=["projects"])
app.include_router(translate_router, prefix="/translate", tags=["translate"])
app.include_router(metadata_router, prefix="/metadata", tags=["metadata"])


@app.get("/")
def health_check():
    return {"status": "ok", "service": "ln-translator-api"}
