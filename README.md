# AI Clip Studio

Complete full-stack AI video research, highlight discovery, 9:16 vertical clip editing, and YouTube publishing platform.

This repository includes **both**:
1. **Live Web Studio** — React + TypeScript + Vite + Tailwind CSS frontend with a Node.js/Express server powered by Gemini AI and persistent local JSON storage (runs immediately on port `3000`).
2. **Local Python & Windows Desktop Stack** — Complete runnable **FastAPI**, **Faster-Whisper (CPU int8)**, **PySceneDetect + OpenCV**, **Ollama (Qwen 2.5)**, **Sentence Transformers**, **FFmpeg**, **SQLite + Supabase PostgreSQL schema**, **YouTube Data API v3**, **Tauri 2 desktop shell**, and **pytest** test suite.

---

## Project Structure

- `src/` — React + TypeScript + Tailwind frontend (10 studio modules + 9:16 Canvas Editor).
- `server.ts` — Express API server (Gemini AI research/analysis/transcription, persistent `storage/app_state.json`, and ZIP exporter).
- `backend/` — Modular Python FastAPI backend (`app/api`, `app/services`, `app/workers`, `app/models`, `app/database`).
- `desktop/src-tauri/` — Tauri 2 Windows desktop shell with explicit user-controlled folder permissions.
- `tests/` — Automated `pytest` test suite for backend services.
- `.vscode/` — Ready-to-use VS Code settings and FastAPI launch configuration.
- `.env.example` & `backend/.env.example` — Safe environment templates (no secrets committed).

---

## Quick Start (VS Code)

### 1. Frontend & Live Preview Server (Node.js 20+)

```bash
cp .env.example .env
npm install
npm run dev
```

Open `http://localhost:3000`.

### 2. Python FastAPI Backend (CPU-Optimized for 16 GB RAM / Intel i5)

```bash
cd backend
cp .env.example .env
python -m venv .venv

# Windows PowerShell:
.venv\Scripts\Activate.ps1
# macOS / Linux:
source .venv/bin/activate

# Install CPU-only PyTorch first to avoid large CUDA downloads:
pip install torch --index-url https://download.pytorch.org/whl/cpu
pip install -r requirements.txt

uvicorn app.main:app --reload --host 127.0.0.1 --port 8000
```

Interactive OpenAPI docs: `http://127.0.0.1:8000/docs`

### 3. Local AI & Video Dependencies (Optional for Full Offline Mode)

- **FFmpeg**: Install via `winget install Gyan.FFmpeg` (Windows) or `brew install ffmpeg` (macOS).
- **Ollama**: Install from `https://ollama.com`, then pull the CPU-friendly model:
  ```bash
  ollama pull qwen2.5:3b
  ```

### 4. Supabase Cloud Sync Setup (Optional)

1. Create a Supabase project.
2. Open **SQL Editor** and run `backend/app/database/supabase_schema.sql`.
3. Fill `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, and set `ENABLE_SUPABASE_SYNC=true` in `backend/.env`.

When `ENABLE_SUPABASE_SYNC=false`, the backend automatically runs offline using **SQLite** (`storage/ai_clip_studio.db`).

### 5. Run Tests

```bash
cd backend
PYTHONPATH=. pytest ../tests/test_services.py -v
```

### 6. Build Windows Desktop App (Tauri 2)

Requires Rust (`rustup`) and Node.js 20+:

```bash
cd desktop
npm install
npx tauri dev
```

---

## Source Compliance & Privacy

- Public YouTube videos are **never** downloaded automatically. YouTube Research stores links and metadata for study only.
- Video transcription, scene detection, highlight scoring, and 9:16 exports require an **authorized local video file** supplied by the creator.
- Highlight scores (0–100) reflect editorial structure signals only — they do not predict virality or guarantee monetization.
- OAuth credentials and API keys live strictly in `.env` files (never hardcoded in frontend code or committed to Git).
