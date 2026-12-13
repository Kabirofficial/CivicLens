from contextlib import asynccontextmanager
import os
import uuid
from typing import Optional

from fastapi import (
    BackgroundTasks,
    Depends,
    FastAPI,
    File,
    Form,
    HTTPException,
    UploadFile,
    status,
)
from fastapi.middleware.cors import CORSMiddleware
from fastapi.security import OAuth2PasswordBearer, OAuth2PasswordRequestForm
from jose import JWTError, jwt
from pydantic import BaseModel
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.future import select

from core.config import settings
from core.geo import find_nearby_reports_async
from core.security import create_access_token, get_password_hash, verify_password
from core.tasks import enqueue_validation_job
from core.vision import validate_image_bytes
from database.connection import AsyncSessionLocal, get_db, init_db
from database.schemas import Report, User, ValidationJob


async def ensure_super_admin() -> None:
    async with AsyncSessionLocal() as db:
        result = await db.execute(
            select(User).where(User.username == settings.SUPER_ADMIN_USER)
        )
        if not result.scalars().first():
            super_admin = User(
                username=settings.SUPER_ADMIN_USER,
                hashed_password=get_password_hash(settings.SUPER_ADMIN_PASS),
                role="super_admin",
                department=None,
            )
            db.add(super_admin)
            await db.commit()


@asynccontextmanager
async def lifespan(_app: FastAPI):
    os.makedirs(settings.UPLOAD_DIR, exist_ok=True)
    await init_db()
    await ensure_super_admin()
    yield


app = FastAPI(title="CivicLens Professional API", lifespan=lifespan)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origin_list,
    allow_methods=["*"],
    allow_headers=["*"],
)

oauth2_scheme = OAuth2PasswordBearer(tokenUrl="token")


async def get_current_user(
    token: str = Depends(oauth2_scheme), db: AsyncSession = Depends(get_db)
):
    try:
        payload = jwt.decode(
            token, settings.SECRET_KEY, algorithms=[settings.ALGORITHM]
        )
        username: Optional[str] = payload.get("sub")
        if username is None:
            raise HTTPException(status_code=401, detail="Invalid credentials")
    except JWTError:
        raise HTTPException(status_code=401, detail="Invalid token")

    result = await db.execute(select(User).where(User.username == username))
    user = result.scalars().first()
    if user is None:
        raise HTTPException(status_code=401, detail="User not found")
    return user


def require_super_admin(current_user: User = Depends(get_current_user)) -> User:
    if current_user.role != "super_admin":
        raise HTTPException(status_code=403, detail="Super admin privileges required")
    return current_user


@app.get("/health")
async def health_check():
    return {
        "status": "ok",
        "task_backend": "celery" if settings.use_celery else "background_tasks",
    }


@app.post("/token")
async def login(
    form_data: OAuth2PasswordRequestForm = Depends(), db: AsyncSession = Depends(get_db)
):
    result = await db.execute(select(User).where(User.username == form_data.username))
    user = result.scalars().first()

    if not user or not verify_password(form_data.password, user.hashed_password):
        raise HTTPException(status_code=400, detail="Incorrect username or password")

    access_token = create_access_token(data={"sub": user.username})
    return {
        "access_token": access_token,
        "token_type": "bearer",
        "role": user.role,
        "department": user.department,
    }


class CreateUserRequest(BaseModel):
    username: str
    password: str
    role: str = "dept_admin"
    department: str


class UpdateUserRequest(BaseModel):
    password: Optional[str] = None
    role: Optional[str] = None
    department: Optional[str] = None


@app.get("/admin/users")
async def get_all_users(
    _admin: User = Depends(require_super_admin), db: AsyncSession = Depends(get_db)
):
    result = await db.execute(select(User))
    users = result.scalars().all()
    return [
        {"username": u.username, "role": u.role, "department": u.department}
        for u in users
    ]


@app.post("/admin/create-user")
async def create_municipal_user(
    new_user: CreateUserRequest,
    _admin: User = Depends(require_super_admin),
    db: AsyncSession = Depends(get_db),
):
    result = await db.execute(select(User).where(User.username == new_user.username))
    if result.scalars().first():
        raise HTTPException(status_code=400, detail="Username exists")

    db_user = User(
        username=new_user.username,
        hashed_password=get_password_hash(new_user.password),
        role=new_user.role,
        department=new_user.department,
    )
    db.add(db_user)
    await db.commit()
    return {"message": "User created"}


@app.delete("/admin/user/{username}")
async def delete_user(
    username: str,
    _admin: User = Depends(require_super_admin),
    db: AsyncSession = Depends(get_db),
):
    result = await db.execute(select(User).where(User.username == username))
    user = result.scalars().first()

    if not user:
        raise HTTPException(status_code=404, detail="User not found")

    await db.delete(user)
    await db.commit()
    return {"message": "User deleted"}


@app.patch("/admin/user/{username}")
async def update_user(
    username: str,
    update_data: UpdateUserRequest,
    _admin: User = Depends(require_super_admin),
    db: AsyncSession = Depends(get_db),
):
    result = await db.execute(select(User).where(User.username == username))
    user = result.scalars().first()

    if not user:
        raise HTTPException(status_code=404, detail="User not found")

    if update_data.password:
        user.hashed_password = get_password_hash(update_data.password)
    if update_data.role:
        user.role = update_data.role
    if update_data.department:
        user.department = update_data.department

    await db.commit()
    return {"message": "User updated"}


@app.post("/report", status_code=status.HTTP_202_ACCEPTED)
async def submit_report(
    background_tasks: BackgroundTasks,
    latitude: float = Form(...),
    longitude: float = Form(...),
    file: UploadFile = File(...),
    db: AsyncSession = Depends(get_db),
):
    contents = await file.read()
    try:
        validate_image_bytes(contents)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))

    job_id = str(uuid.uuid4())
    os.makedirs(settings.UPLOAD_DIR, exist_ok=True)
    image_path = os.path.join(settings.UPLOAD_DIR, f"{job_id}.img")
    with open(image_path, "wb") as f:
        f.write(contents)

    job = ValidationJob(
        id=job_id,
        status="pending",
        latitude=latitude,
        longitude=longitude,
        image_path=image_path,
    )
    db.add(job)
    await db.commit()

    queue_backend = enqueue_validation_job(job_id, background_tasks)
    return {
        "job_id": job_id,
        "status": "pending",
        "poll_url": f"/report/status/{job_id}",
        "queue": queue_backend,
    }


@app.get("/report/status/{job_id}")
async def get_report_job_status(job_id: str, db: AsyncSession = Depends(get_db)):
    result = await db.execute(select(ValidationJob).where(ValidationJob.id == job_id))
    job = result.scalars().first()
    if not job:
        raise HTTPException(status_code=404, detail="Validation job not found")

    return {
        "job_id": job.id,
        "status": job.status,
        "id": job.report_id,
        "report_id": job.report_id,
        "original_id": job.original_id,
        "issue": job.detected_issue,
        "confidence": job.confidence,
        "assigned_to": job.assigned_to,
        "location": {
            "city": job.city,
            "state": job.state,
            "lat": job.latitude,
            "lon": job.longitude,
        },
        "detail": job.error_message,
    }


class StatusUpdate(BaseModel):
    status: str


@app.patch("/admin/report/{report_id}/status")
async def update_report_status(
    report_id: str,
    update: StatusUpdate,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    result = await db.execute(select(Report).where(Report.id == report_id))
    report = result.scalars().first()

    if not report:
        raise HTTPException(status_code=404, detail="Report not found")

    if (
        current_user.role == "dept_admin"
        and current_user.department
        and report.department != current_user.department
    ):
        raise HTTPException(status_code=403, detail="Forbidden for this department")

    report.status = update.status
    await db.commit()
    return {"message": "Status updated"}


@app.get("/admin/reports")
async def get_all_reports(
    current_user: User = Depends(get_current_user), db: AsyncSession = Depends(get_db)
):
    stmt = select(Report).order_by(Report.timestamp.desc())

    if current_user.role == "dept_admin" and current_user.department:
        stmt = stmt.where(Report.department == current_user.department)

    result = await db.execute(stmt)
    return result.scalars().all()


@app.get("/public/nearby")
async def get_nearby_reports(
    lat: float,
    lon: float,
    radius: float = 1000,
    db: AsyncSession = Depends(get_db),
):
    return await find_nearby_reports_async(
        db, latitude=lat, longitude=lon, radius_meters=radius
    )
