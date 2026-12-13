# 🏙️ CivicLens — AI-Powered Smart City Infrastructure Platform

![Python](https://img.shields.io/badge/Python-3.11+-3776AB?style=for-the-badge&logo=python&logoColor=white)
![FastAPI](https://img.shields.io/badge/FastAPI-Async_API-009688?style=for-the-badge&logo=fastapi&logoColor=white)
![Celery](https://img.shields.io/badge/Celery-Redis_Queue-37814A?style=for-the-badge&logo=celery&logoColor=white)
![PostGIS](https://img.shields.io/badge/PostgreSQL-PostGIS-336791?style=for-the-badge&logo=postgresql&logoColor=white)
![React](https://img.shields.io/badge/React_19-Vite_Tailwind-61DAFB?style=for-the-badge&logo=react&logoColor=black)
![YOLOv8](https://img.shields.io/badge/Vision-YOLOv8-7C3AED?style=for-the-badge)
![Pytest](https://img.shields.io/badge/Tests-10_Passing-16A34A?style=for-the-badge&logo=pytest&logoColor=white)

**CivicLens** is an AI-verified civic infrastructure reporting platform. Citizens upload road or sanitation issue photos with GPS coordinates; an asynchronous worker pipeline validates each image using a custom **YOLOv8** model, blocks duplicate reports within a **100 m / 7-day** geospatial radius, and routes verified tickets to the responsible municipal department.

---

## 🏗️ Architecture

```mermaid
flowchart LR
    UI["React + Vite Client"] -->|"POST /report (202 Accepted)"| API["FastAPI Backend"]
    UI -->|"GET /report/status/{job_id}"| API
    API -->|"Enqueue job_id"| Q{"Task Queue"}
    Q -->|"Docker / Prod (Celery + Redis)"| W["Celery Worker"]
    Q -->|"Lightweight Fallback"| BG["FastAPI BackgroundTasks"]
    W -->|"YOLOv8 best.pt"| CV["Vision Validator"]
    BG -->|"YOLOv8 best.pt"| CV
    CV -->|"ST_DWithin (100m, 7d)"| DB[("PostgreSQL + PostGIS")]
    API -->|"SQLAlchemy Async"| DB
```

### Key Engineering Upgrades
- **Non-Blocking Async Inference Queue:** `POST /report` immediately validates image headers, persists a `ValidationJob` (`pending`), and returns `202 Accepted` with a `job_id`. Workers transition jobs through `pending` → `processing` → `verified` / `duplicate` / `rejected` / `failed` while the frontend polls `GET /report/status/{job_id}`.
- **Dual Queue Backend:** Runs **Celery + Redis** out of the box in Docker Compose (`TASK_QUEUE_BACKEND=celery`) and automatically falls back to **FastAPI `BackgroundTasks`** when no Redis broker is configured (ideal for local runs, `pytest`, or single-container deployments).
- **Geospatial Optimization (PostGIS + Indexed Bounding Box):**
  - On PostgreSQL, `init_db()` enables `postgis`, adds a `geography(Point, 4326)` column (`geom`) synced by trigger, builds a **GiST spatial index** (`ix_reports_geom`), and queries duplicates/nearby reports via `ST_DWithin` + `ST_Distance`.
  - On SQLite, queries pre-filter using a **composite B-tree bounding-box index** (`ix_reports_cat_ts_lat_lon`, `ix_reports_lat_lon`) before running exact Haversine checks only on local candidates.
- **Role-Based Access Control (RBAC):** OAuth2 + JWT authentication separating `super_admin` (full system + team CRUD) and `dept_admin` (scoped strictly to their own department's report queue and status updates).

---

## 📊 Geospatial Latency Benchmark

Measured with [`backend/scripts/benchmark_geo.py`](backend/scripts/benchmark_geo.py) across **12,000 simulated reports** (`50` randomized 100 m duplicate-radius queries, SQLite dialect):

| Query Strategy | Mean (ms) | p50 (ms) | p95 (ms) | Max (ms) |
|---|---:|---:|---:|---:|
| Legacy Python Haversine Scan | 25.539 | 23.363 | 42.263 | 43.806 |
| **Indexed B-Tree Bounding Box + Haversine** | **0.661** | **0.625** | **0.817** | **1.387** |

To benchmark **PostGIS `ST_DWithin` (GiST)** against PostgreSQL in Docker:
```bash
docker compose exec backend python scripts/benchmark_geo.py --rows 12000 --queries 50 --database-url postgresql+psycopg2://civiclens:civiclens@db:5432/civiclens
```

---

## 📸 Screenshots

### 📱 Citizen App (Mobile)
| Home Screen | Report Management | Side Bar | User Management |
|:---:|:---:|:---:|:---:|
| <img src="screenshots/mobile%201.jpg" width="200" /> | <img src="screenshots/mobile%202.jpg" width="200" /> | <img src="screenshots/mobile%203.jpg" width="200" /> | <img src="screenshots/mobile%204.jpg" width="200" /> |

### 💻 Admin Dashboard (Desktop)
| Reports Management | Citizen Portal |
|:---:|:---:|
| <img src="screenshots/window%201.png" width="100%" /> | <img src="screenshots/window%202.png" width="100%" /> |

---

## 🛠️ Tech Stack

| Layer | Technologies |
|---|---|
| **Frontend** | React 19, Vite 7, Tailwind CSS v4, React Router, Axios, Lucide Icons |
| **Backend API** | Python 3.11+, FastAPI, SQLAlchemy 2 (Async), Pydantic Settings, OAuth2 JWT (`python-jose`, `passlib`/`bcrypt`) |
| **Async Workers** | Celery 5, Redis 7, FastAPI `BackgroundTasks` fallback |
| **Database & Geo** | PostgreSQL 16 + PostGIS (`ST_DWithin`, GiST), SQLite (`aiosqlite`) for lightweight dev/tests |
| **Computer Vision** | Ultralytics YOLOv8 (`backend/models/best.pt`), Pillow, OpenCV |
| **Testing & Infra** | Pytest, `pytest-asyncio`, `httpx`, Docker & Docker Compose, Render + Vercel configs |

---

## 🔌 API Reference

| Method | Endpoint | Auth | Description |
|---|---|---|---|
| `GET` | `/health` | Public | Health check + active task queue backend |
| `POST` | `/report` | Public | Upload photo + `latitude`, `longitude`; returns `202` with `job_id` |
| `GET` | `/report/status/{job_id}` | Public | Poll validation job (`pending` / `processing` / `verified` / `duplicate` / `rejected`) |
| `GET` | `/public/nearby` | Public | Query reports within `radius` meters of `lat`, `lon` |
| `POST` | `/token` | Public | OAuth2 password login returning JWT, `role`, and `department` |
| `GET` | `/admin/reports` | Staff JWT | List reports (`super_admin`: all, `dept_admin`: own department) |
| `PATCH` | `/admin/report/{report_id}/status` | Staff JWT | Update report status (department-scoped for `dept_admin`) |
| `GET` / `POST` | `/admin/users`, `/admin/create-user` | `super_admin` | List and create department staff accounts |
| `PATCH` / `DELETE` | `/admin/user/{username}` | `super_admin` | Update or remove department staff accounts |

---

## 🚀 Quick Start

### Option A: Docker Compose (Full Stack + PostGIS + Redis + Celery)
```bash
git clone https://github.com/Kabirofficial/CivicLens.git
cd CivicLens
docker compose up --build
```
- **Frontend:** `http://localhost:5173`
- **Backend API & Docs:** `http://localhost:8000/docs`
- **PostgreSQL + PostGIS:** `localhost:5432`
- **Redis:** `localhost:6379`

### Option B: Local Development

#### 1. Backend
```bash
cd backend
python -m venv venv
# Windows: venv\Scripts\activate
# macOS/Linux: source venv/bin/activate
pip install -r requirements.txt
cp .env.example .env
uvicorn main:app --reload
```

#### 2. Frontend
```bash
cd frontend
npm install
cp .env.example .env
npm run dev
```
Open `http://localhost:5173`.

---

## 🧪 Running Tests & Benchmarks

```bash
cd backend
pytest -v
python scripts/benchmark_geo.py --rows 12000 --queries 50
```

The integration suite in [`backend/tests/test_integration.py`](backend/tests/test_integration.py) validates:
- Health & JWT login (`200` / `400`)
- Unauthenticated (`401`) and cross-role (`403`) RBAC protection
- Super-admin user CRUD & department-scoped report isolation
- Async `POST /report` (`202 pending`) → polling `GET /report/status/{job_id}` (`verified` / `rejected`) with mocked YOLOv8
- 100 m duplicate blocking (`duplicate` + `original_id`) and `> 100 m` / expired 7-day non-duplicate creation
- Celery worker dispatch routing

---

## ☁️ Deployment (Render + Vercel)

- **Backend (Render):** Blueprint provided in [`render.yaml`](render.yaml) (FastAPI Docker service + PostgreSQL 16 database, `/health` check, and `TASK_QUEUE_BACKEND=background` for single-service free-tier deployment, or add Redis + Celery worker for distributed inference). Set `CORS_ORIGINS` to your Vercel URL.
- **Frontend (Vercel):** Set Root Directory to `frontend`, add [`frontend/vercel.json`](frontend/vercel.json) (included for SPA routing), and configure `VITE_API_URL` to your deployed backend URL.

---

## ⚙️ Environment Variables

### Backend (`backend/.env`)
| Variable | Default | Description |
|---|---|---|
| `DATABASE_URL` | `sqlite+aiosqlite:///./sql_app.db` | Async/sync DB URI (`postgres://` auto-normalized for Render/Railway) |
| `SECRET_KEY` | `civiclens-dev-secret-change-in-prod` | JWT signing secret |
| `SUPER_ADMIN_USER` | `admin` | Default seeded super-admin username |
| `SUPER_ADMIN_PASS` | `admin123` | Default seeded super-admin password |
| `TASK_QUEUE_BACKEND` | `auto` | `auto`, `celery`, or `background` |
| `REDIS_URL` | *(empty)* | Redis broker/result URL when using Celery |
| `CORS_ORIGINS` | `*` | Comma-separated allowed frontend origins |
| `DUPLICATE_RADIUS_METERS` | `100.0` | Geospatial deduplication radius |
| `DUPLICATE_WINDOW_DAYS` | `7` | Lookback window for duplicate checks |

### Frontend (`frontend/.env`)
| Variable | Default | Description |
|---|---|---|
| `VITE_API_URL` | `http://127.0.0.1:8000` | Base URL of the FastAPI backend |

---

## 👨‍💻 Author
**Kabir Thayani (Jingg)** · [GitHub Profile](https://github.com/Kabirofficial)
