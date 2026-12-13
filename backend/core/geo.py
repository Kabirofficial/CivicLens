import math
from datetime import datetime, timedelta, timezone
from typing import Optional

from sqlalchemy import and_, select, text
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import Session

from core.logic import calculate_distance
from database.schemas import Report

EARTH_RADIUS_METERS = 6_371_000.0

_POSTGIS_DUPLICATE_SQL = text(
    """
    SELECT id
    FROM reports
    WHERE category = :category
      AND timestamp >= :cutoff_time
      AND ST_DWithin(
            geom,
            ST_SetSRID(ST_MakePoint(:longitude, :latitude), 4326)::geography,
            :radius_meters
          )
    ORDER BY ST_Distance(
        geom,
        ST_SetSRID(ST_MakePoint(:longitude, :latitude), 4326)::geography
    ) ASC
    LIMIT 1
    """
)


def _pick_nearest_report(
    candidates: list[Report],
    latitude: float,
    longitude: float,
    radius_meters: float,
) -> Optional[Report]:
    nearest: Optional[Report] = None
    nearest_dist = float("inf")
    for candidate in candidates:
        dist = calculate_distance(latitude, longitude, candidate.latitude, candidate.longitude)
        if dist <= radius_meters and dist < nearest_dist:
            nearest = candidate
            nearest_dist = dist
    return nearest


def compute_bounding_box(
    latitude: float, longitude: float, radius_meters: float
) -> tuple[float, float, float, float]:
    """Compute a conservative (min_lat, max_lat, min_lon, max_lon) bounding box."""
    lat_delta = math.degrees(radius_meters / EARTH_RADIUS_METERS)
    cos_lat = max(abs(math.cos(math.radians(latitude))), 1e-6)
    lon_delta = math.degrees(radius_meters / (EARTH_RADIUS_METERS * cos_lat))
    return (
        latitude - lat_delta,
        latitude + lat_delta,
        longitude - lon_delta,
        longitude + lon_delta,
    )


def _get_dialect_name(session) -> str:
    bind = session.get_bind() if hasattr(session, "get_bind") else session.bind
    return bind.dialect.name if bind is not None else "sqlite"


async def find_duplicate_report_async(
    db: AsyncSession,
    *,
    category: str,
    latitude: float,
    longitude: float,
    radius_meters: float = 100.0,
    window_days: int = 7,
) -> Optional[Report]:
    """Find an existing report of the same category within radius_meters and window_days."""
    cutoff_time = datetime.now(timezone.utc).replace(tzinfo=None) - timedelta(days=window_days)
    dialect = _get_dialect_name(db)

    if dialect == "postgresql":
        res = await db.execute(
            _POSTGIS_DUPLICATE_SQL,
            {
                "category": category,
                "cutoff_time": cutoff_time,
                "longitude": longitude,
                "latitude": latitude,
                "radius_meters": radius_meters,
            },
        )
        row = res.first()
        if not row:
            return None
        report_res = await db.execute(select(Report).where(Report.id == row[0]))
        return report_res.scalars().first()

    # Indexed bounding-box pre-filter for SQLite / non-PostGIS databases
    min_lat, max_lat, min_lon, max_lon = compute_bounding_box(
        latitude, longitude, radius_meters
    )
    stmt = select(Report).where(
        and_(
            Report.category == category,
            Report.timestamp >= cutoff_time,
            Report.latitude >= min_lat,
            Report.latitude <= max_lat,
            Report.longitude >= min_lon,
            Report.longitude <= max_lon,
        )
    )
    candidates = list((await db.execute(stmt)).scalars().all())
    return _pick_nearest_report(candidates, latitude, longitude, radius_meters)


def find_duplicate_report_sync(
    db: Session,
    *,
    category: str,
    latitude: float,
    longitude: float,
    radius_meters: float = 100.0,
    window_days: int = 7,
) -> Optional[Report]:
    """Synchronous duplicate check for Celery workers (PostGIS ST_DWithin or indexed bbox)."""
    cutoff_time = datetime.now(timezone.utc).replace(tzinfo=None) - timedelta(days=window_days)
    dialect = _get_dialect_name(db)

    if dialect == "postgresql":
        row = db.execute(
            _POSTGIS_DUPLICATE_SQL,
            {
                "category": category,
                "cutoff_time": cutoff_time,
                "longitude": longitude,
                "latitude": latitude,
                "radius_meters": radius_meters,
            },
        ).first()
        if not row:
            return None
        return db.execute(select(Report).where(Report.id == row[0])).scalars().first()

    min_lat, max_lat, min_lon, max_lon = compute_bounding_box(
        latitude, longitude, radius_meters
    )
    stmt = select(Report).where(
        and_(
            Report.category == category,
            Report.timestamp >= cutoff_time,
            Report.latitude >= min_lat,
            Report.latitude <= max_lat,
            Report.longitude >= min_lon,
            Report.longitude <= max_lon,
        )
    )
    candidates = list(db.execute(stmt).scalars().all())
    return _pick_nearest_report(candidates, latitude, longitude, radius_meters)


async def find_nearby_reports_async(
    db: AsyncSession,
    *,
    latitude: float,
    longitude: float,
    radius_meters: float = 1000.0,
    limit: int = 100,
) -> list[Report]:
    """Find nearby reports ordered by timestamp descending using PostGIS or indexed bbox."""
    dialect = _get_dialect_name(db)

    if dialect == "postgresql":
        sql = text(
            """
            SELECT id
            FROM reports
            WHERE ST_DWithin(
                geom,
                ST_SetSRID(ST_MakePoint(:longitude, :latitude), 4326)::geography,
                :radius_meters
            )
            ORDER BY timestamp DESC
            LIMIT :limit
            """
        )
        rows = (
            await db.execute(
                sql,
                {
                    "longitude": longitude,
                    "latitude": latitude,
                    "radius_meters": radius_meters,
                    "limit": limit,
                },
            )
        ).fetchall()
        if not rows:
            return []
        ids = [r[0] for r in rows]
        reports_res = await db.execute(
            select(Report).where(Report.id.in_(ids)).order_by(Report.timestamp.desc())
        )
        return list(reports_res.scalars().all())

    min_lat, max_lat, min_lon, max_lon = compute_bounding_box(
        latitude, longitude, radius_meters
    )
    stmt = (
        select(Report)
        .where(
            and_(
                Report.latitude >= min_lat,
                Report.latitude <= max_lat,
                Report.longitude >= min_lon,
                Report.longitude <= max_lon,
            )
        )
        .order_by(Report.timestamp.desc())
    )
    candidates = (await db.execute(stmt)).scalars().all()

    nearby = []
    for report in candidates:
        dist = calculate_distance(latitude, longitude, report.latitude, report.longitude)
        if dist <= radius_meters:
            nearby.append(report)
            if len(nearby) >= limit:
                break
    return nearby
