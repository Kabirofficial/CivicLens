import io
import os
import sys
from pathlib import Path

import pytest
from PIL import Image
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine

BACKEND_DIR = Path(__file__).resolve().parent.parent
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

# Configure deterministic test environment before importing app modules
os.environ.setdefault("DATABASE_URL", "sqlite+aiosqlite:///./test_bootstrap.db")
os.environ.setdefault("SECRET_KEY", "test-secret-key")
os.environ.setdefault("SUPER_ADMIN_USER", "admin")
os.environ.setdefault("SUPER_ADMIN_PASS", "admin123")
os.environ["TASK_QUEUE_BACKEND"] = "background"

import core.tasks as tasks_module
import database.connection as conn_module
import main as main_module
from core.config import settings
from core.vision import DetectionResult
from database.connection import Base, get_db


def make_png_bytes(color=(120, 120, 120)) -> bytes:
    buf = io.BytesIO()
    img = Image.new("RGB", (64, 64), color=color)
    img.save(buf, format="PNG")
    return buf.getvalue()


@pytest.fixture()
async def test_env(tmp_path, monkeypatch):
    db_file = tmp_path / "test_civiclens.db"
    upload_dir = tmp_path / "uploads"
    upload_dir.mkdir(parents=True, exist_ok=True)

    test_engine = create_async_engine(
        f"sqlite+aiosqlite:///{db_file.as_posix()}", echo=False
    )
    TestSessionLocal = async_sessionmaker(
        bind=test_engine, class_=AsyncSession, expire_on_commit=False
    )

    monkeypatch.setattr(settings, "UPLOAD_DIR", str(upload_dir))
    monkeypatch.setattr(settings, "TASK_QUEUE_BACKEND", "background")
    monkeypatch.setattr(conn_module, "engine", test_engine)
    monkeypatch.setattr(conn_module, "AsyncSessionLocal", TestSessionLocal)
    monkeypatch.setattr(tasks_module, "AsyncSessionLocal", TestSessionLocal)
    monkeypatch.setattr(main_module, "AsyncSessionLocal", TestSessionLocal)

    # Disable outbound Nominatim calls during tests
    monkeypatch.setattr(
        tasks_module,
        "get_location_details",
        lambda lat, lon: ("123 Civic Ave, Test City", "Test City", "Test State"),
    )

    # Default mock YOLOv8 detector returning a high-confidence pothole
    monkeypatch.setattr(
        tasks_module,
        "detect_infrastructure_issue",
        lambda _bytes: DetectionResult(
            detected_issue="pothole",
            confidence=0.91,
            detections=[{"class": "pothole", "confidence": 0.91}],
        ),
    )

    async with test_engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)

    await main_module.ensure_super_admin()

    async def override_get_db():
        async with TestSessionLocal() as session:
            try:
                yield session
            finally:
                await session.close()

    main_module.app.dependency_overrides[get_db] = override_get_db

    yield {
        "app": main_module.app,
        "session_factory": TestSessionLocal,
        "monkeypatch": monkeypatch,
        "make_png_bytes": make_png_bytes,
    }

    main_module.app.dependency_overrides.clear()
    await test_engine.dispose()
