"""Optional Supabase cloud database and authentication client wrapper."""

from __future__ import annotations

import logging
from typing import Any, Dict, Optional

from app.config import settings

logger = logging.getLogger(__name__)


class SupabaseService:
    """Isolates Supabase access so the app runs offline on SQLite when unconfigured."""

    def __init__(self) -> None:
        self._client = None
        if settings.enable_supabase_sync and settings.supabase_url and settings.supabase_anon_key:
            try:
                from supabase import create_client

                key = settings.supabase_service_role_key or settings.supabase_anon_key
                self._client = create_client(settings.supabase_url, key)
            except Exception as exc:
                logger.warning("Supabase client unavailable; falling back to local SQLite: %s", exc)
                self._client = None

    @property
    def is_configured(self) -> bool:
        return self._client is not None

    def upsert_record(self, table: str, payload: Dict[str, Any]) -> Optional[Dict[str, Any]]:
        if not self._client:
            return None
        response = self._client.table(table).upsert(payload).execute()
        return response.data[0] if response.data else None

    def fetch_user_rows(self, table: str, user_id: str) -> list[Dict[str, Any]]:
        if not self._client:
            return []
        response = self._client.table(table).select("*").eq("user_id", user_id).execute()
        return list(response.data or [])

    def verify_jwt(self, access_token: str) -> Optional[Dict[str, Any]]:
        """Verify a Supabase Auth JWT bearer token."""
        if not self._client or not access_token:
            return None
        try:
            res = self._client.auth.get_user(access_token)
            if res and res.user:
                return {"id": res.user.id, "email": res.user.email}
            return None
        except Exception as exc:
            logger.warning("Supabase JWT verification failed: %s", exc)
            return None


supabase_service = SupabaseService()
