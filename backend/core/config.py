import os
import tempfile
from typing import Optional
from pydantic_settings import BaseSettings, SettingsConfigDict


def _normalize_async_db_url(url: str) -> str:
    if url.startswith("postgres://"):
        return url.replace("postgres://", "postgresql+asyncpg://", 1)
    if url.startswith("postgresql://") and "+asyncpg" not in url:
        return url.replace("postgresql://", "postgresql+asyncpg://", 1)
    return url


def _normalize_sync_db_url(url: str) -> str:
    if url.startswith("postgres://"):
        return url.replace("postgres://", "postgresql+psycopg2://", 1)
    if url.startswith("postgresql+asyncpg://"):
        return url.replace("postgresql+asyncpg://", "postgresql+psycopg2://", 1)
    if url.startswith("sqlite+aiosqlite://"):
        return url.replace("sqlite+aiosqlite://", "sqlite://", 1)
    return url


class Settings(BaseSettings):
    DATABASE_URL: str = "sqlite+aiosqlite:///./sql_app.db"
    SECRET_KEY: str = "civiclens-dev-secret-change-in-prod"
    ALGORITHM: str = "HS256"
    ACCESS_TOKEN_EXPIRE_MINUTES: int = 120
    SUPER_ADMIN_USER: str = "admin"
    SUPER_ADMIN_PASS: str = "admin123"

    CORS_ORIGINS: str = "*"

    # Task queue configuration: "auto", "celery", or "background"
    TASK_QUEUE_BACKEND: str = "auto"
    REDIS_URL: Optional[str] = None
    CELERY_BROKER_URL: Optional[str] = None
    CELERY_RESULT_BACKEND: Optional[str] = None

    # Computer Vision configuration
    YOLO_MODEL_PATH: str = "models/best.pt"
    YOLO_CONFIDENCE_THRESHOLD: float = 0.25

    # Geospatial configuration
    DUPLICATE_RADIUS_METERS: float = 100.0
    DUPLICATE_WINDOW_DAYS: int = 7

    # Temporary upload storage shared between API & worker
    UPLOAD_DIR: str = os.path.join(tempfile.gettempdir(), "civiclens_uploads")

    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    @property
    def async_database_url(self) -> str:
        return _normalize_async_db_url(self.DATABASE_URL)

    @property
    def sync_database_url(self) -> str:
        return _normalize_sync_db_url(self.DATABASE_URL)

    @property
    def effective_celery_broker_url(self) -> Optional[str]:
        return self.CELERY_BROKER_URL or self.REDIS_URL

    @property
    def effective_celery_result_backend(self) -> Optional[str]:
        return self.CELERY_RESULT_BACKEND or self.REDIS_URL

    @property
    def use_celery(self) -> bool:
        mode = self.TASK_QUEUE_BACKEND.lower().strip()
        if mode == "celery":
            return True
        if mode == "background":
            return False
        return bool(self.effective_celery_broker_url)

    @property
    def cors_origin_list(self) -> list[str]:
        if self.CORS_ORIGINS.strip() == "*":
            return ["*"]
        return [o.strip() for o in self.CORS_ORIGINS.split(",") if o.strip()]


settings = Settings()
