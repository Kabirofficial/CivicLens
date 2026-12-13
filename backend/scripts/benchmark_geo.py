"""
Benchmark geospatial duplicate-radius (100 m) query latency across 10,000+ reports.

Compares:
  1. Legacy naive Python Haversine scan over matching category/window rows
  2. Indexed SQL bounding-box query + exact Haversine filter
  3. PostGIS ST_DWithin with GiST spatial index (when run against PostgreSQL)

Usage:
  python scripts/benchmark_geo.py --rows 12000 --queries 50
  python scripts/benchmark_geo.py --database-url postgresql+psycopg2://civiclens:civiclens@localhost:5432/civiclens
"""

import argparse
import math
import os
import random
import statistics
import sys
import tempfile
import time
import uuid
from datetime import datetime, timedelta, timezone

from sqlalchemy import create_engine, select, text
from sqlalchemy.orm import sessionmaker

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from core.geo import compute_bounding_box, find_duplicate_report_sync
from core.logic import calculate_distance
from database.connection import Base, POSTGIS_SETUP_STATEMENTS
from database.schemas import Report


def _percentile(sorted_vals: list[float], pct: float) -> float:
    if not sorted_vals:
        return 0.0
    idx = min(len(sorted_vals) - 1, math.ceil(pct / 100.0 * len(sorted_vals)) - 1)
    return sorted_vals[idx]


def _summarize(name: str, latencies_ms: list[float]) -> dict:
    ordered = sorted(latencies_ms)
    return {
        "name": name,
        "mean_ms": round(statistics.mean(ordered), 3),
        "p50_ms": round(_percentile(ordered, 50), 3),
        "p95_ms": round(_percentile(ordered, 95), 3),
        "p99_ms": round(_percentile(ordered, 99), 3),
        "max_ms": round(ordered[-1], 3),
    }


def seed_reports(session, count: int, center_lat: float, center_lon: float) -> None:
    rng = random.Random(42)
    categories = ["pothole", "garbage_pile", "overflowing"]
    now = datetime.now(timezone.utc).replace(tzinfo=None)
    batch = []
    for i in range(count):
        # Spread points over ~30 km x 30 km urban grid
        lat = center_lat + rng.uniform(-0.15, 0.15)
        lon = center_lon + rng.uniform(-0.15, 0.15)
        cat = categories[i % len(categories)]
        ts = now - timedelta(hours=rng.randint(1, 240))
        batch.append(
            {
                "id": str(uuid.uuid4())[:8],
                "category": cat,
                "latitude": lat,
                "longitude": lon,
                "confidence": 0.85,
                "department": "Roads Dept" if cat == "pothole" else "Sanitation Dept",
                "timestamp": ts,
                "status": "Submitted",
                "city": "Benchmark City",
                "state": "Benchmark State",
            }
        )
        if len(batch) >= 2000:
            session.bulk_insert_mappings(Report, batch)
            session.commit()
            batch.clear()
    if batch:
        session.bulk_insert_mappings(Report, batch)
        session.commit()


def naive_python_haversine(session, category: str, lat: float, lon: float) -> bool:
    cutoff = datetime.now(timezone.utc).replace(tzinfo=None) - timedelta(days=7)
    rows = (
        session.execute(
            select(Report).where(
                Report.category == category,
                Report.timestamp >= cutoff,
            )
        )
        .scalars()
        .all()
    )
    for row in rows:
        if calculate_distance(lat, lon, row.latitude, row.longitude) <= 100.0:
            return True
    return False


def indexed_bbox_query(session, category: str, lat: float, lon: float) -> bool:
    cutoff = datetime.now(timezone.utc).replace(tzinfo=None) - timedelta(days=7)
    min_lat, max_lat, min_lon, max_lon = compute_bounding_box(lat, lon, 100.0)
    candidates = (
        session.execute(
            select(Report).where(
                Report.category == category,
                Report.timestamp >= cutoff,
                Report.latitude >= min_lat,
                Report.latitude <= max_lat,
                Report.longitude >= min_lon,
                Report.longitude <= max_lon,
            )
        )
        .scalars()
        .all()
    )
    for c in candidates:
        if calculate_distance(lat, lon, c.latitude, c.longitude) <= 100.0:
            return True
    return False


def run_benchmark(database_url: str, rows: int, queries: int) -> None:
    engine = create_engine(database_url, echo=False)
    Base.metadata.create_all(engine)

    is_pg = engine.dialect.name == "postgresql"
    if is_pg:
        with engine.begin() as conn:
            for stmt in POSTGIS_SETUP_STATEMENTS:
                conn.execute(text(stmt))

    Session = sessionmaker(bind=engine)
    center_lat, center_lon = 19.0760, 72.8777

    with Session() as session:
        existing = session.execute(text("SELECT COUNT(*) FROM reports")).scalar() or 0
        if existing < rows:
            print(f"Seeding {rows - existing} simulated reports...")
            seed_reports(session, rows - existing, center_lat, center_lon)

        if is_pg:
            session.execute(text("ANALYZE reports;"))
            session.commit()

        rng = random.Random(123)
        probe_points = [
            (
                center_lat + rng.uniform(-0.15, 0.15),
                center_lon + rng.uniform(-0.15, 0.15),
            )
            for _ in range(queries)
        ]

        # Warmup
        indexed_bbox_query(session, "pothole", center_lat, center_lon)

        naive_times = []
        for lat, lon in probe_points:
            t0 = time.perf_counter()
            naive_python_haversine(session, "pothole", lat, lon)
            naive_times.append((time.perf_counter() - t0) * 1000.0)

        bbox_times = []
        for lat, lon in probe_points:
            t0 = time.perf_counter()
            indexed_bbox_query(session, "pothole", lat, lon)
            bbox_times.append((time.perf_counter() - t0) * 1000.0)

        results = [
            _summarize("Legacy Python Haversine Scan", naive_times),
            _summarize("Indexed B-Tree Bounding Box + Haversine", bbox_times),
        ]

        if is_pg:
            find_duplicate_report_sync(
                session, category="pothole", latitude=center_lat, longitude=center_lon
            )
            pg_times = []
            for lat, lon in probe_points:
                t0 = time.perf_counter()
                find_duplicate_report_sync(
                    session, category="pothole", latitude=lat, longitude=lon
                )
                pg_times.append((time.perf_counter() - t0) * 1000.0)
            results.append(_summarize("PostGIS ST_DWithin (GiST Index)", pg_times))

    total_rows = 0
    with Session() as session:
        total_rows = session.execute(text("SELECT COUNT(*) FROM reports")).scalar() or 0

    dialect_name = engine.dialect.name
    engine.dispose()

    print(f"\nCivicLens Geospatial Benchmark ({total_rows} reports, {queries} queries, dialect={dialect_name})")
    print("-" * 86)
    print(f"{'Strategy':<42} {'Mean (ms)':>10} {'p50 (ms)':>10} {'p95 (ms)':>10} {'Max (ms)':>10}")
    print("-" * 86)
    for r in results:
        print(
            f"{r['name']:<42} {r['mean_ms']:>10.3f} {r['p50_ms']:>10.3f} {r['p95_ms']:>10.3f} {r['max_ms']:>10.3f}"
        )
    print("-" * 86)


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--rows", type=int, default=12000)
    parser.add_argument("--queries", type=int, default=50)
    parser.add_argument("--database-url", type=str, default=None)
    args = parser.parse_args()

    if args.database_url:
        run_benchmark(args.database_url, args.rows, args.queries)
    else:
        with tempfile.TemporaryDirectory() as tmpdir:
            db_path = os.path.join(tmpdir, "bench.db")
            run_benchmark(f"sqlite:///{db_path}", args.rows, args.queries)
