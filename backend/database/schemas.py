import uuid
from datetime import datetime, timezone
from sqlalchemy import Column, String, Float, DateTime, Index
from database.connection import Base


def _utcnow_naive() -> datetime:
    return datetime.now(timezone.utc).replace(tzinfo=None)


class User(Base):
    __tablename__ = "users"
    id = Column(String, primary_key=True, default=lambda: str(uuid.uuid4()))
    username = Column(String, unique=True, index=True, nullable=False)
    hashed_password = Column(String, nullable=False)
    role = Column(String, default="dept_admin", nullable=False)
    department = Column(String, nullable=True)


class Report(Base):
    __tablename__ = "reports"
    __table_args__ = (
        Index("ix_reports_cat_ts_lat_lon", "category", "timestamp", "latitude", "longitude"),
        Index("ix_reports_lat_lon", "latitude", "longitude"),
    )

    id = Column(String, primary_key=True, default=lambda: str(uuid.uuid4())[:8])
    category = Column(String, index=True, nullable=False)
    latitude = Column(Float, nullable=False)
    longitude = Column(Float, nullable=False)
    confidence = Column(Float, nullable=True)
    department = Column(String, index=True, nullable=False)
    timestamp = Column(DateTime, default=_utcnow_naive, index=True, nullable=False)
    status = Column(String, default="Submitted", nullable=False)
    image_url = Column(String, nullable=True)
    address = Column(String, nullable=True)
    city = Column(String, nullable=True)
    state = Column(String, nullable=True)


class ValidationJob(Base):
    __tablename__ = "validation_jobs"

    id = Column(String, primary_key=True, default=lambda: str(uuid.uuid4()))
    status = Column(String, default="pending", index=True, nullable=False)
    latitude = Column(Float, nullable=False)
    longitude = Column(Float, nullable=False)
    image_path = Column(String, nullable=True)
    detected_issue = Column(String, nullable=True)
    confidence = Column(Float, nullable=True)
    report_id = Column(String, nullable=True)
    original_id = Column(String, nullable=True)
    assigned_to = Column(String, nullable=True)
    city = Column(String, nullable=True)
    state = Column(String, nullable=True)
    error_message = Column(String, nullable=True)
    created_at = Column(DateTime, default=_utcnow_naive, nullable=False)
    updated_at = Column(DateTime, default=_utcnow_naive, onupdate=_utcnow_naive, nullable=False)
