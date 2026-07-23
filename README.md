# LN Translator

A local web application for importing EPUB/TXT light novels, generating a Translation Bible, translating chapters with the Gemini API, editing results, and exporting the finished work.

**Author:** Vũ Thanh Phong  
**License:** MIT  
**Copyright:** © 2026 Vũ Thanh Phong

## Features

- Import EPUB and TXT files.
- Preserve the real chapter content instead of guessing chapter numbers from EPUB order.
- Translate selected chapters or run an automatic queue.
- Batch up to 3 chapters while keeping a conservative 50,000-character ceiling.
- Generate a Translation Bible and glossary from the source text.
- Compare raw and translated text in a split editor.
- Find and replace across selected chapters.
- Autosave the current project in the browser.
- Backup and restore projects with JSON files.
- Export translated content to Word or EPUB.
- Use multiple Gemini models in priority order.
- Optional local BGM player and visual themes.

## Public Edition

This repository intentionally excludes personal assistant code, private character artwork, personal dialogue, API keys, local environments, and generated dependencies.

## Requirements

- Windows 10 or 11
- Python 3.11 or newer
- Node.js `^20.19.0` or `>=22.12.0`
- A Gemini API key

## Quick Start

1. Clone or download the repository.
2. Run `setup-project.bat`.
3. Open `backend/.env` and replace `your_api_key_here` with your Gemini API key.
4. Run `start-all.bat`.
5. Open `http://localhost:5173`.

## Manual Setup

### Backend

```powershell
cd backend
python -m venv .venv
.\.venv\Scripts\activate
pip install -r requirements.txt
copy .env.example .env
python -m uvicorn app.main:app --reload --host 127.0.0.1 --port 8000
```

### Frontend

```powershell
cd frontend
npm ci
npm run dev
```

## Project Structure

```text
LN-Translator-Public/
├─ backend/
│  ├─ app/
│  │  ├─ api/routes/
│  │  └─ services/
│  ├─ .env.example
│  └─ requirements.txt
├─ frontend/
│  ├─ public/
│  ├─ src/
│  ├─ package.json
│  └─ package-lock.json
├─ setup-project.bat
├─ start-all.bat
├─ LICENSE
├─ GITHUB_UPLOAD_GUIDE.md
└─ README.md
```

## Security

- Never commit `backend/.env`.
- Do not paste an API key into frontend source code.
- Public Edition uses its own browser storage namespace, separate from the private build. Use the JSON Backup feature before clearing browser data or switching browser profiles.

## Notes

- Gemini availability, pricing, and quota depend on the API project and selected model.
- This project is designed for local use. Review translated text before publishing it.
- Only translate content that you are legally allowed to process.

## License

Released under the MIT License. See [LICENSE](LICENSE).

## Publishing to GitHub

See [GITHUB_UPLOAD_GUIDE.md](GITHUB_UPLOAD_GUIDE.md) for a step-by-step Vietnamese guide.
