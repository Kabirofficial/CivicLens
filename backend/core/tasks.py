import asyncio
import logging
import os
from typing import Optional

from fastapi import BackgroundTasks
from sqlalchemy.future import select

from core.config import settings
from core.geo import find_duplicate_report_async, find_duplicate_report_sync
from core.logic import assign_department, get_location_details
from core.vision import DetectionResult, detect_infrastructure_issue
from database.connection import AsyncSessionLocal, get_sync_session_factory
from database.schemas import Report, ValidationJob

logger = logging.getLogger(__name__)


def _cleanup_file(path: Optional[str]) -> None:
    if path and os.path.exists(path):
        try:
            os.remove(path)
        except OSError:
            logger.warning("Failed to remove temporary upload %s", path)


def _apply_detection_and_build_report(
    job: ValidationJob,
    detection: DetectionResult,
    duplicate: Optional[Report],
    location_details: Optional[tuple[Optional[str], Optional[str], Optional[str]]] = None,
) -> Optional[Report]:
    """Apply detection + duplicate check results onto job and return a new Report if verified."""
    job.confidence = detection.confidence

    if not detection.detected_issue:
        job.status = "rejected"
        job.error_message = "No significant infrastructure issue detected."
        return None

    job.detected_issue = detection.detected_issue

    if duplicate is not None:
        job.status = "duplicate"
        job.original_id = duplicate.id
        job.report_id = duplicate.id
        job.assigned_to = duplicate.department
        job.city = duplicate.city
        job.state = duplicate.state
        return None

    full_address, city, state = location_details or ("Unknown Location", "Unknown", "Unknown")
    dept = assign_department(detection.detected_issue)

    new_report = Report(
        category=detection.detected_issue,
        latitude=job.latitude,
        longitude=job.longitude,
        confidence=detection.confidence,
        department=dept,
        address=full_address,
        city=city,
        state=state,
    )
    job.status = "verified"
    job.assigned_to = dept
    job.city = city
    job.state = state
    return new_report


async def process_validation_job_async(
    job_id: str, session_factory=None
) -> None:
    """Execute YOLOv8 validation + geospatial deduplication asynchronously via BackgroundTasks."""
    factory = session_factory or AsyncSessionLocal
    image_path: Optional[str] = None

    async with factory() as db:
        result = await db.execute(select(ValidationJob).where(ValidationJob.id == job_id))
        job = result.scalars().first()
        if not job:
            return

        image_path = job.image_path
        job.status = "processing"
        await db.commit()

        try:
            if not image_path or not os.path.exists(image_path):
                raise FileNotFoundError("Uploaded image payload missing for job")

            with open(image_path, "rb") as f:
                image_bytes = f.read()

            detection = await asyncio.to_thread(detect_infrastructure_issue, image_bytes)

            duplicate = None
            location_details = None
            if detection.detected_issue:
                duplicate = await find_duplicate_report_async(
                    db,
                    category=detection.detected_issue,
                    latitude=job.latitude,
                    longitude=job.longitude,
                    radius_meters=settings.DUPLICATE_RADIUS_METERS,
                    window_days=settings.DUPLICATE_WINDOW_DAYS,
                )
                if duplicate is None:
                    location_details = await asyncio.to_thread(
                        get_location_details, job.latitude, job.longitude
                    )

            new_report = _apply_detection_and_build_report(
                job, detection, duplicate, location_details
            )
            if new_report is not None:
                db.add(new_report)
                await db.flush()
                job.report_id = new_report.id

            await db.commit()
        except Exception as exc:
            logger.exception("Validation job %s failed", job_id)
            job.status = "failed"
            job.error_message = str(exc)
            await db.commit()
        finally:
            _cleanup_file(image_path)


def process_validation_job_sync(job_id: str) -> None:
    """Execute YOLOv8 validation + geospatial deduplication synchronously inside Celery worker."""
    factory = get_sync_session_factory()
    image_path: Optional[str] = None

    with factory() as db:
        job = db.execute(
            select(ValidationJob).where(ValidationJob.id == job_id)
        ).scalars().first()
        if not job:
            return

        image_path = job.image_path
        job.status = "processing"
        db.commit()

        try:
            if not image_path or not os.path.exists(image_path):
                raise FileNotFoundError("Uploaded image payload missing for job")

            with open(image_path, "rb") as f:
                image_bytes = f.read()

            detection = detect_infrastructure_issue(image_bytes)

            duplicate = None
            location_details = None
            if detection.detected_issue:
                duplicate = find_duplicate_report_sync(
                    db,
                    category=detection.detected_issue,
                    latitude=job.latitude,
                    longitude=job.longitude,
                    radius_meters=settings.DUPLICATE_RADIUS_METERS,
                    window_days=settings.DUPLICATE_WINDOW_DAYS,
                )
                if duplicate is None:
                    location_details = get_location_details(job.latitude, job.longitude)

            new_report = _apply_detection_and_build_report(
                job, detection, duplicate, location_details
            )
            if new_report is not None:
                db.add(new_report)
                db.flush()
                job.report_id = new_report.id

            db.commit()
        except Exception as exc:
            logger.exception("Celery validation job %s failed", job_id)
            job.status = "failed"
            job.error_message = str(exc)
            db.commit()
        finally:
            _cleanup_file(image_path)


def enqueue_validation_job(
    job_id: str, background_tasks: BackgroundTasks
) -> str:
    """Dispatch validation job to Celery+Redis when configured, else FastAPI BackgroundTasks."""
    if settings.use_celery:
        from workers.celery_app import validate_report_job

        validate_report_job.delay(job_id)
        return "celery"

    background_tasks.add_task(process_validation_job_async, job_id)
    return "background_tasks"
