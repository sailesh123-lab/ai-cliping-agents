# Run AI Clip Studio Locally in VS Code

This ZIP includes the **complete runnable full-stack web app** (`src/`, `server/`, `server.ts`, `package.json`, `vite.config.ts`) plus the companion Python FastAPI backend (`backend/`), Google Colab 15 GB RAM MCP notebook (`backend/colab_15gb_mcp_worker.ipynb`), and Tauri 2 desktop files (`desktop/`).

---

## 1. Prerequisites

1. **Node.js 20+** (recommended: Node 22 LTS) — https://nodejs.org/
2. **FFmpeg & FFprobe** (required for cutting clips, 9:16 exports, and 2D story MP4 rendering):
   - **Windows (PowerShell):** `winget install Gyan.FFmpeg`
   - **macOS:** `brew install ffmpeg`
   - **Ubuntu/Debian:** `sudo apt update && sudo apt install -y ffmpeg`
   - Verify in terminal: `ffmpeg -version`
3. **Optional — Ollama** (to run local `qwen3.5:4b` & Gemma on your own PC):
   - Download from https://ollama.com/
   - Pull your models:
     ```bash
     ollama pull qwen3.5:4b
     ollama pull hf.co/ggml-org/gemma-4-E4B-it-GGUF:Q4_0
     ```

---

## 2. Quick Start in VS Code

1. Unzip **`ai-clip-studio-full-app.zip`**.
2. Open the **`ai-clip-studio`** folder in **VS Code** (`File > Open Folder...`).
3. Open a terminal inside VS Code (`Ctrl + `` ` or `Terminal > New Terminal`) and run:

   ```bash
   npm install
   ```

   *(If you ever see an `ERESOLVE` peer dependency error from an older copy of `package.json`, run `npm install --legacy-peer-deps` instead.)*

4. Copy `.env.example` to `.env`:
   - **Windows (PowerShell):** `Copy-Item .env.example .env`
   - **macOS / Linux:** `cp .env.example .env`
   - *(If `.env.example` was skipped or hidden during extraction on Windows, create `.env` directly with Notepad or `Set-Content .env 'PORT=3000'`.)*

5. Open `.env` and fill in only the keys you want to use (never share or commit `.env`):
   - `YOUTUBE_API_KEY` — YouTube Data API v3 (for gaming discovery)
   - `TAVILY_API_KEY` — Tavily Search API (for creator/topic research)
   - `GEMINI_API_KEY` — Optional fallback AI, Hindi/Hinglish transcription & 2D story voice narration
   - `HF_TOKEN` — Optional **free** Hugging Face token (unlocks **FLUX.1 Schnell**, **FLUX.1 Dev**, **SDXL Lightning**, **SD 3.5 Turbo**, **Playground v2.5**, **SDXL 1.0** in 2D Story Studio)
   - `LOCAL_LLM_BASE_URL` — Default `http://localhost:11434/v1` (works automatically on your PC when Ollama is running!)
   - `LOCAL_SD_URL` — Optional local Stable Diffusion WebUI URL (e.g. `http://127.0.0.1:7860`)
   - `TELEGRAM_BOT_TOKEN` & `TELEGRAM_CHAT_ID` — Optional push finished clips to your phone
   - `YOUTUBE_OAUTH_ACCESS_TOKEN` — Optional direct YouTube Shorts upload

6. Start the web app:

   ```bash
   npm run dev
   ```

7. Open **http://localhost:3000** in your browser!

> **Tip:** You can also press **F5** inside VS Code and pick **Run AI Clip Studio Web App (npm run dev)** from the Run & Debug panel.

---

## 3. Running Production Build (Optional)

```bash
npm run build
npm run start
```

---

## 4. Optional: Python FastAPI Companion Backend

If you want to run the Python backend in `backend/`:

```bash
cd backend
python -m venv .venv
# Windows: .venv\Scripts\activate
# macOS/Linux: source .venv/bin/activate
pip install -r requirements.txt
uvicorn app.main:app --reload --port 8000
```

## 5. Optional: Free Google Colab 15 GB RAM MCP Worker

Open **`backend/colab_15gb_mcp_worker.ipynb`** in Google Colab, run all cells, copy the printed `https://....trycloudflare.com` URL, and paste it inside the **Colab 15 GB MCP** tab of the web app.
