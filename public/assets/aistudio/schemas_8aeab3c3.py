from pydantic import BaseModel, Field
from typing import Literal

class DiscoverRequest(BaseModel):
    query: str = Field(min_length=2, max_length=300)
    max_results: int = Field(default=8, ge=1, le=20)
    youtube_license_filter: Literal["any", "creativeCommon"] = "any"

class CreateJobRequest(BaseModel):
    video_id: str
    video_url: str
    title: str = ""
    channel_title: str = ""

class PermissionRequest(BaseModel):
    basis: Literal["owner", "written_permission", "creative_commons", "public_domain", "other"]
    evidence_text: str = Field(min_length=8, max_length=4000)
    evidence_url: str | None = None
    attested: bool

class ApproveClipRequest(BaseModel):
    approved: bool
    reviewer_note: str | None = None
