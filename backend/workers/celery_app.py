from celery import Celery
from core.config import settings
from core.tasks import process_validation_job_sync

broker_url = settings.effective_celery_broker_url or "redis://localhost:6379/0"
result_backend = settings.effective_celery_result_backend or broker_url

celery_app = Celery(
    "civiclens",
    broker=broker_url,
    backend=result_backend,
)

celery_app.conf.update(
    task_serializer="json",
    accept_content=["json"],
    result_serializer="json",
    timezone="UTC",
    enable_utc=True,
    task_track_started=True,
    worker_prefetch_multiplier=1,
)


@celery_app.task(name="civiclens.validate_report_job", bind=True, max_retries=2)
def validate_report_job(self, job_id: str):
    process_validation_job_sync(job_id)
    return {"job_id": job_id, "status": "completed"}
