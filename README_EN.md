# LN Translator

[Tiếng Việt](README.md) | [English](README_EN.md)

A local web application for importing EPUB/TXT light novels, generating a Translation Bible, translating chapters with the Gemini API, editing results, and exporting the finished work to Word or EPUB.

**Author:** Vũ Thanh Phong  
**License:** MIT  
**Copyright:** © 2026 Vũ Thanh Phong

## Features

- Import EPUB and TXT files.
- Preserve the real content of each EPUB item instead of guessing chapter numbers from file order.
- Translate selected chapters or run an automatic queue.
- Batch up to 3 chapters with a conservative 50,000-character ceiling.
- Generate a Translation Bible and glossary from the source text.
- Compare raw and translated text in a split editor.
- Find and replace across selected chapters.
- Autosave the current project in the browser.
- Backup and restore projects with JSON files.
- Export translated content to Word or EPUB.
- Use multiple Gemini models in priority order.
- Optional local BGM player and visual themes.

## Requirements

- Windows 10 or Windows 11
- Python 3.11 or newer
- Node.js `^20.19.0` or `>=22.12.0`
- A Gemini API key

## Quick Start

1. Clone or download the repository.
2. Run `setup-project.bat`.
3. Open `backend/.env`.
4. Replace `your_api_key_here` with your Gemini API key.
5. Run `start-all.bat`.
6. Open `http://localhost:5173`.

Example `.env` content:

```env
GEMINI_API_KEY=your_api_key_here
```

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
├─ README_EN.md
└─ README.md
```

## Security

- Never commit `backend/.env`.
- Do not place API keys directly in frontend source code.
- Use the JSON Backup feature before clearing browser data or switching browser profiles.

## Notes

- Gemini availability, pricing, and quota depend on the API project and selected model.
- This project is designed for local use.
- Review translated text before publishing it.
- Only process content that you are legally allowed to use.

## License

Released under the MIT License. See [LICENSE](LICENSE).
