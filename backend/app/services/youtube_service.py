"""Official YouTube Data API v3 research & authorized OAuth 2.0 publishing helper.

IMPORTANT: Never download arbitrary YouTube videos or store account passwords.
"""

from __future__ import annotations

import logging
from pathlib import Path
from typing import Any, Dict, List

import httpx

from app.config import settings

logger = logging.getLogger(__name__)

YOUTUBE_SEARCH_URL = "https://www.googleapis.com/youtube/v3/search"
YOUTUBE_VIDEOS_URL = "https://www.googleapis.com/youtube/v3/videos"
YOUTUBE_UPLOAD_SCOPES = [
    "https://www.googleapis.com/auth/youtube.upload",
    "https://www.googleapis.com/auth/youtube.readonly",
]


async def search_youtube_videos(query: str, max_results: int = 10) -> List[Dict[str, Any]]:
    """Query the official YouTube Data API v3 for research metadata only."""
    if not settings.youtube_api_key:
        raise RuntimeError("YOUTUBE_API_KEY is not configured in backend/.env.")

    async with httpx.AsyncClient(timeout=20.0) as client:
        res = await client.get(
            YOUTUBE_SEARCH_URL,
            params={
                "part": "snippet",
                "type": "video",
                "q": query,
                "maxResults": max_results,
                "key": settings.youtube_api_key,
            },
        )
        res.raise_for_status()
        items = res.json().get("items", [])

    video_ids = [item["id"]["videoId"] for item in items if item.get("id", {}).get("videoId")]
    durations: Dict[str, str] = {}
    if video_ids:
        async with httpx.AsyncClient(timeout=20.0) as client:
            detail = await client.get(
                YOUTUBE_VIDEOS_URL,
                params={
                    "part": "contentDetails",
                    "id": ",".join(video_ids),
                    "key": settings.youtube_api_key,
                },
            )
            if detail.status_code == 200:
                for row in detail.json().get("items", []):
                    durations[row["id"]] = row.get("contentDetails", {}).get("duration", "")

    results: List[Dict[str, Any]] = []
    for item in items:
        vid_id = item.get("id", {}).get("videoId", "")
        snippet = item.get("snippet", {})
        if not vid_id:
            continue
        results.append(
            {
                "youtube_url": f"https://www.youtube.com/watch?v={vid_id}",
                "title": snippet.get("title", ""),
                "channel_name": snippet.get("channelTitle", ""),
                "description": snippet.get("description", ""),
                "thumbnail_url": snippet.get("thumbnails", {}).get("high", {}).get("url", ""),
                "published_text": snippet.get("publishedAt", "")[:10],
                "duration_text": durations.get(vid_id, ""),
            }
        )
    return results


def upload_approved_video(
    video_path: Path,
    title: str,
    description: str,
    privacy_status: str,
    oauth_credentials: Any,
    explicit_user_approval: bool,
) -> Dict[str, Any]:
    """Upload an approved original video using the official YouTube Data API v3."""
    if not explicit_user_approval:
        raise PermissionError("Explicit user approval is required before uploading to YouTube.")
    if not video_path.exists():
        raise FileNotFoundError(f"Exported clip not found: {video_path}")

    from googleapiclient.discovery import build
    from googleapiclient.http import MediaFileUpload

    youtube = build("youtube", "v3", credentials=oauth_credentials)
    body = {
        "snippet": {
            "title": title[:100],
            "description": description[:5000],
            "categoryId": "27",
        },
        "status": {"privacyStatus": privacy_status},
    }
    media = MediaFileUpload(str(video_path), chunksize=-1, resumable=True, mimetype="video/mp4")
    request = youtube.videos().insert(part="snippet,status", body=body, media_body=media)
    response = request.execute()
    return {"youtube_video_id": response.get("id", ""), "status": "uploaded"}
