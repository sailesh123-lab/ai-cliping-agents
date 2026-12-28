from pathlib import Path
from fastapi import FastAPI, HTTPException, UploadFile, File
from fastapi.responses import FileResponse
from .config import settings
from .db import get_supabase
from .schemas import DiscoverRequest, CreateJobRequest, PermissionRequest, ApproveClipRequest
from .services.discovery import discover
from .services.pipeline import analyze_job, render_candidate

app=FastAPI(title="SaileshGPT Viral Clipping API",version="0.1.0")

# LOCAL DEVELOPMENT ONLY. Replace with verified Supabase Auth JWT middleware.
def owner_id():
    return settings.dev_owner_id

@app.get("/health")
def health():
    return {"ok":True,"model":settings.litellm_model,"review_required":True}

@app.post("/api/discover")
def api_discover(req:DiscoverRequest):
    try: return discover(req.query,req.max_results,req.youtube_license_filter)
    except Exception as e: raise HTTPException(502,str(e))

@app.post("/api/jobs")
def create_job(req:CreateJobRequest):
    try:
        return get_supabase().table("clip_jobs").insert({
            "owner_id":owner_id(),"video_id":req.video_id,"video_url":req.video_url,
            "title":req.title,"channel_title":req.channel_title,
            "status":"permission_required","permission_status":"pending"
        }).execute().data[0]
    except Exception as e: raise HTTPException(500,str(e))

@app.post("/api/jobs/{job_id}/permission")
def permission(job_id:str,req:PermissionRequest):
    if not req.attested: raise HTTPException(400,"Explicit attestation is required.")
    if req.basis=="creative_commons" and not req.evidence_url:
        raise HTTPException(400,"Provide a URL showing the license evidence.")
    # Never auto-approve a rights claim from a form submission alone.
    # A trusted reviewer must inspect the evidence and change the job status.
    status="needs_review"
    try:
        sb=get_supabase()
        job=sb.table("clip_jobs").select("id").eq("id",job_id).eq("owner_id",owner_id()).single().execute().data
        if not job: raise HTTPException(404,"Job not found")
        sb.table("permission_records").insert({
            "owner_id":owner_id(),"job_id":job_id,"basis":req.basis,
            "evidence_text":req.evidence_text,"evidence_url":req.evidence_url,
            "attested":True,"review_status":status
        }).execute()
        sb.table("clip_jobs").update({"permission_status":status}).eq("id",job_id).eq("owner_id",owner_id()).execute()
        return {"permission_status":status,"note":"This stores your attestation; it does not independently verify legal rights."}
    except HTTPException: raise
    except Exception as e: raise HTTPException(500,str(e))

@app.post("/api/jobs/{job_id}/source")
async def upload_source(job_id:str,file:UploadFile=File(...)):
    sb=get_supabase()
    job=sb.table("clip_jobs").select("id,permission_status").eq("id",job_id).eq("owner_id",owner_id()).single().execute().data
    if not job: raise HTTPException(404,"Job not found")
    if job["permission_status"]!="approved": raise HTTPException(403,"Record approved permission before uploading.")
    ext=Path(file.filename or "").suffix.lower()
    if ext not in {".mp4",".mov",".mkv",".webm",".m4v"}: raise HTTPException(400,"Unsupported video format.")
    folder=settings.media_path/owner_id()/job_id
    folder.mkdir(parents=True,exist_ok=True)
    dest=folder/("authorized_source"+ext)
    size=0
    with dest.open("wb") as out:
        while chunk:=await file.read(1024*1024):
            size+=len(chunk)
            if size>settings.max_upload_mb*1024*1024:
                dest.unlink(missing_ok=True); raise HTTPException(413,"Upload too large.")
            out.write(chunk)
    sb.table("clip_jobs").update({"source_path":str(dest),"status":"source_uploaded"}).eq("id",job_id).eq("owner_id",owner_id()).execute()
    return {"uploaded":True,"bytes":size,"filename":dest.name}

@app.post("/api/jobs/{job_id}/analyze")
def analyze(job_id:str):
    try: return analyze_job(job_id,owner_id())
    except PermissionError as e: raise HTTPException(403,str(e))
    except ValueError as e: raise HTTPException(400,str(e))
    except Exception as e: raise HTTPException(500,str(e))

@app.get("/api/jobs/{job_id}/clips")
def clips(job_id:str):
    try:
        return get_supabase().table("clip_candidates").select("*").eq("job_id",job_id).eq("owner_id",owner_id()).order("score",desc=True).execute().data
    except Exception as e: raise HTTPException(500,str(e))

@app.post("/api/clips/{clip_id}/approve")
def approve(clip_id:str,req:ApproveClipRequest):
    try:
        sb=get_supabase()
        c=sb.table("clip_candidates").select("id,job_id").eq("id",clip_id).eq("owner_id",owner_id()).single().execute().data
        if not c: raise HTTPException(404,"Clip not found")
        j=sb.table("clip_jobs").select("permission_status").eq("id",c["job_id"]).eq("owner_id",owner_id()).single().execute().data
        if not j or j["permission_status"]!="approved": raise HTTPException(403,"Permission not approved.")
        status="approved" if req.approved else "rejected"
        sb.table("clip_candidates").update({"status":status,"reviewer_note":req.reviewer_note}).eq("id",clip_id).eq("owner_id",owner_id()).execute()
        return {"clip_status":status}
    except HTTPException: raise
    except Exception as e: raise HTTPException(500,str(e))

@app.post("/api/clips/{clip_id}/render")
def render(clip_id:str):
    try: return {"status":"rendered","output_path":render_candidate(clip_id,owner_id())}
    except PermissionError as e: raise HTTPException(403,str(e))
    except Exception as e: raise HTTPException(500,str(e))

@app.get("/api/clips/{clip_id}/file")
def file(clip_id:str):
    try:
        c=get_supabase().table("clip_candidates").select("output_path").eq("id",clip_id).eq("owner_id",owner_id()).single().execute().data
        if not c or not c.get("output_path") or not Path(c["output_path"]).exists():
            raise HTTPException(404,"Rendered file not found")
        return FileResponse(c["output_path"],media_type="video/mp4",filename=f"{clip_id}.mp4")
    except HTTPException: raise
    except Exception as e: raise HTTPException(500,str(e))
