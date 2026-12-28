# SaileshGPT Viral Clipping Agent

Review-first YouTube Shorts pipeline starter.

## Safety and rights
- YouTube/Tavily search results are discovery metadata only.
- A public YouTube URL does not grant reuse rights.
- A Creative Commons label is a license signal; check the actual terms and attribution requirements.
- This app does not download YouTube videos or extract audio from YouTube URLs.
- Upload a source video you own or are authorized to process.
- Permission status is an attestation/evidence workflow, not an automated legal determination.
- A human must approve each clip before rendering.

## Stack
- Qwen3.5 4B through Ollama + LiteLLM
- YouTube Data API v3 + Tavily
- faster-whisper (CPU INT8)
- FFmpeg
- FastAPI
- Supabase Postgres
- Existing SaileshGPT frontend calls the REST API

## Setup (Windows 11)
1. Install Python 3.11+, Ollama, and FFmpeg. Confirm `ffmpeg -version`.
2. In PowerShell:
   ```powershell
   cd backend
   py -3.11 -m venv .venv
   .\.venv\Scripts\Activate.ps1
   pip install -r requirements.txt
   copy .env.example .env
   ```
3. Run `ollama pull qwen3.5:4b` and ensure Ollama is running.
4. Create a Supabase project; run `supabase/schema.sql` in SQL Editor.
5. Create a private Storage bucket named `clip-assets` (production storage migration is left as a next step; this starter stores temporary media locally).
6. Enable YouTube Data API v3 in Google Cloud. Get a Tavily key at https://app.tavily.com.
7. Fill `backend/.env`.
8. Run:
   ```powershell
   uvicorn app.main:app --reload --host 127.0.0.1 --port 8000
   ```
9. Open http://127.0.0.1:8000/docs.

## First run
1. `POST /api/discover` with `{"query":"gaming highlights","max_results":5}`.
2. Create a job using a returned YouTube video ID.
3. Record permission at `/api/jobs/{job_id}/permission`. This always creates `needs_review`; it does not auto-approve.
4. Inspect the evidence yourself as the trusted reviewer. For this local single-user prototype only, after verifying the evidence, manually set `clip_jobs.permission_status = 'approved'` for that job in Supabase Table Editor. Do not expose this manual shortcut in a public multi-user app; build an authenticated reviewer/admin endpoint with an audit trail first.
5. Upload your authorized original file to `/api/jobs/{job_id}/source` (multipart field `file`).
6. Run `/api/jobs/{job_id}/analyze`.
7. Review candidates at `/api/jobs/{job_id}/clips`.
8. Approve one with `/api/clips/{clip_id}/approve`.
9. Render using `/api/clips/{clip_id}/render`.
10. Download `/api/clips/{clip_id}/file`.

## API
- GET `/health`
- POST `/api/discover`
- POST `/api/jobs`
- POST `/api/jobs/{job_id}/permission`
- POST `/api/jobs/{job_id}/source`
- POST `/api/jobs/{job_id}/analyze`
- GET `/api/jobs/{job_id}/clips`
- POST `/api/clips/{clip_id}/approve`
- POST `/api/clips/{clip_id}/render`
- GET `/api/clips/{clip_id}/file`

## Security before deployment
This local starter uses `DEV_OWNER_ID` and a Supabase service-role key. It is NOT production-ready for public deployment. Add Supabase JWT verification, derive owner ID from the verified token, apply per-user authorization to every route, upload limits, rate limiting, CSRF/CORS restrictions, malware scanning, and private object storage. Never put the service-role key in frontend code.
