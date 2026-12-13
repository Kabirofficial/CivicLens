from sqlalchemy import create_engine, text
from sqlalchemy.ext.asyncio import create_async_engine, AsyncSession, async_sessionmaker
from sqlalchemy.orm import declarative_base, sessionmaker
from core.config import settings

engine = create_async_engine(settings.async_database_url, echo=False, pool_pre_ping=True)

AsyncSessionLocal = async_sessionmaker(
    bind=engine, class_=AsyncSession, expire_on_commit=False
)

Base = declarative_base()

_sync_engine = None
_SyncSessionLocal = None


def get_sync_session_factory():
    global _sync_engine, _SyncSessionLocal
    if _SyncSessionLocal is None:
        _sync_engine = create_engine(settings.sync_database_url, echo=False, pool_pre_ping=True)
        _SyncSessionLocal = sessionmaker(bind=_sync_engine, autocommit=False, autoflush=False)
    return _SyncSessionLocal


POSTGIS_SETUP_STATEMENTS = [
    "CREATE EXTENSION IF NOT EXISTS postgis;",
    "ALTER TABLE reports ADD COLUMN IF NOT EXISTS geom geography(Point, 4326);",
    "UPDATE reports SET geom = ST_SetSRID(ST_MakePoint(longitude, latitude), 4326)::geography WHERE geom IS NULL;",
    "CREATE INDEX IF NOT EXISTS ix_reports_geom ON reports USING GIST (geom);",
    """
    CREATE OR REPLACE FUNCTION sync_reports_geom()
    RETURNS TRIGGER AS $$
    BEGIN
        NEW.geom := ST_SetSRID(ST_MakePoint(NEW.longitude, NEW.latitude), 4326)::geography;
        RETURN NEW;
    END;
    $$ LANGUAGE plpgsql;
    """,
    "DROP TRIGGER IF EXISTS trg_sync_reports_geom ON reports;",
    """
    CREATE TRIGGER trg_sync_reports_geom
    BEFORE INSERT OR UPDATE OF latitude, longitude ON reports
    FOR EACH ROW EXECUTE FUNCTION sync_reports_geom();
    """,
]


async def init_db(target_engine=None):
    db_engine = target_engine or engine
    async with db_engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)
        if db_engine.dialect.name == "postgresql":
            for stmt in POSTGIS_SETUP_STATEMENTS:
                await conn.execute(text(stmt))


async def get_db():
    async with AsyncSessionLocal() as session:
        try:
            yield session
        finally:
            await session.close()
