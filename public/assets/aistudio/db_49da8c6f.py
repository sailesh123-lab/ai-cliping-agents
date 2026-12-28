from supabase import create_client
from .config import settings

def get_supabase():
    if not settings.supabase_url or not settings.supabase_service_role_key:
        raise RuntimeError("Set Supabase URL and service-role key in backend/.env")
    # Server only. Every query must filter by owner_id.
    return create_client(settings.supabase_url, settings.supabase_service_role_key)
