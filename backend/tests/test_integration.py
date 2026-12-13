from datetime import datetime, timedelta, timezone

import httpx
import pytest

import core.tasks as tasks_module
from core.config import settings
from core.logic import DEPT_ROADS, DEPT_WASTE
from core.vision import DetectionResult
from database.schemas import Report


async def _login(client: httpx.AsyncClient, username: str, password: str) -> dict:
    resp = await client.post(
        "/token",
        data={"username": username, "password": password},
    )
    return {"status_code": resp.status_code, "json": resp.json()}


async def _submit_and_poll(
    client: httpx.AsyncClient,
    *,
    lat: float,
    lon: float,
    image_bytes: bytes,
    filename: str = "issue.png",
) -> tuple[dict, dict]:
    submit_resp = await client.post(
        "/report",
        data={"latitude": str(lat), "longitude": str(lon)},
        files={"file": (filename, image_bytes, "image/png")},
    )
    assert submit_resp.status_code == 202
    submit_data = submit_resp.json()
    job_id = submit_data["job_id"]

    # Wait briefly if background task is still running in-process
    for _ in range(20):
        status_resp = await client.get(f"/report/status/{job_id}")
        assert status_resp.status_code == 200
        status_data = status_resp.json()
        if status_data["status"] not in ("pending", "processing"):
            return submit_data, status_data
    pytest.fail(f"Job {job_id} did not reach terminal state")


@pytest.mark.asyncio
async def test_health_endpoint(test_env):
    transport = httpx.ASGITransport(app=test_env["app"])
    async with httpx.AsyncClient(transport=transport, base_url="http://test") as client:
        resp = await client.get("/health")
    assert resp.status_code == 200
    assert resp.json()["status"] == "ok"


@pytest.mark.asyncio
async def test_login_success_and_invalid_credentials(test_env):
    transport = httpx.ASGITransport(app=test_env["app"])
    async with httpx.AsyncClient(transport=transport, base_url="http://test") as client:
        ok = await _login(client, "admin", "admin123")
        assert ok["status_code"] == 200
        assert ok["json"]["role"] == "super_admin"
        assert "access_token" in ok["json"]

        bad = await _login(client, "admin", "wrong-pass")
        assert bad["status_code"] == 400


@pytest.mark.asyncio
async def test_admin_endpoints_require_authentication(test_env):
    transport = httpx.ASGITransport(app=test_env["app"])
    async with httpx.AsyncClient(transport=transport, base_url="http://test") as client:
        assert (await client.get("/admin/users")).status_code == 401
        assert (await client.get("/admin/reports")).status_code == 401
        assert (
            await client.post(
                "/admin/create-user",
                json={"username": "u1", "password": "pw", "department": DEPT_ROADS},
            )
        ).status_code == 401


@pytest.mark.asyncio
async def test_super_admin_user_crud_and_dept_admin_rbac_forbidden(test_env):
    transport = httpx.ASGITransport(app=test_env["app"])
    async with httpx.AsyncClient(transport=transport, base_url="http://test") as client:
        super_token = (await _login(client, "admin", "admin123"))["json"]["access_token"]
        super_headers = {"Authorization": f"Bearer {super_token}"}

        create_resp = await client.post(
            "/admin/create-user",
            json={
                "username": "roads_lead",
                "password": "roads_pass",
                "role": "dept_admin",
                "department": DEPT_ROADS,
            },
            headers=super_headers,
        )
        assert create_resp.status_code == 200

        list_resp = await client.get("/admin/users", headers=super_headers)
        assert list_resp.status_code == 200
        assert any(u["username"] == "roads_lead" for u in list_resp.json())

        # Dept admin cannot view, create, patch, or delete users
        dept_token = (await _login(client, "roads_lead", "roads_pass"))["json"]["access_token"]
        dept_headers = {"Authorization": f"Bearer {dept_token}"}

        assert (await client.get("/admin/users", headers=dept_headers)).status_code == 403
        assert (
            await client.post(
                "/admin/create-user",
                json={"username": "x", "password": "p", "department": DEPT_WASTE},
                headers=dept_headers,
            )
        ).status_code == 403
        assert (
            await client.delete("/admin/user/roads_lead", headers=dept_headers)
        ).status_code == 403

        # Super admin updates & deletes user
        patch_resp = await client.patch(
            "/admin/user/roads_lead",
            json={"department": DEPT_WASTE},
            headers=super_headers,
        )
        assert patch_resp.status_code == 200

        del_resp = await client.delete("/admin/user/roads_lead", headers=super_headers)
        assert del_resp.status_code == 200


@pytest.mark.asyncio
async def test_dept_admin_report_isolation_and_status_update_rbac(test_env):
    Session = test_env["session_factory"]
    async with Session() as db:
        db.add_all(
            [
                Report(
                    id="rep_road",
                    category="pothole",
                    latitude=19.076,
                    longitude=72.877,
                    department=DEPT_ROADS,
                    status="Submitted",
                ),
                Report(
                    id="rep_wast",
                    category="garbage_pile",
                    latitude=19.080,
                    longitude=72.880,
                    department=DEPT_WASTE,
                    status="Submitted",
                ),
            ]
        )
        await db.commit()

    transport = httpx.ASGITransport(app=test_env["app"])
    async with httpx.AsyncClient(transport=transport, base_url="http://test") as client:
        super_token = (await _login(client, "admin", "admin123"))["json"]["access_token"]
        await client.post(
            "/admin/create-user",
            json={
                "username": "roads_emp",
                "password": "secret",
                "role": "dept_admin",
                "department": DEPT_ROADS,
            },
            headers={"Authorization": f"Bearer {super_token}"},
        )

        roads_token = (await _login(client, "roads_emp", "secret"))["json"]["access_token"]
        roads_headers = {"Authorization": f"Bearer {roads_token}"}

        reports_resp = await client.get("/admin/reports", headers=roads_headers)
        assert reports_resp.status_code == 200
        ids = [r["id"] for r in reports_resp.json()]
        assert ids == ["rep_road"]

        # Allowed to update own department's report
        own_patch = await client.patch(
            "/admin/report/rep_road/status",
            json={"status": "Fixing"},
            headers=roads_headers,
        )
        assert own_patch.status_code == 200

        # Forbidden to update another department's report
        other_patch = await client.patch(
            "/admin/report/rep_wast/status",
            json={"status": "Fixed"},
            headers=roads_headers,
        )
        assert other_patch.status_code == 403


@pytest.mark.asyncio
async def test_async_report_submission_and_verified_polling(test_env):
    transport = httpx.ASGITransport(app=test_env["app"])
    async with httpx.AsyncClient(transport=transport, base_url="http://test") as client:
        submit_data, status_data = await _submit_and_poll(
            client,
            lat=19.0760,
            lon=72.8777,
            image_bytes=test_env["make_png_bytes"](),
        )

    assert submit_data["status"] == "pending"
    assert submit_data["queue"] == "background_tasks"
    assert status_data["status"] == "verified"
    assert status_data["issue"] == "pothole"
    assert status_data["confidence"] == pytest.approx(0.91)
    assert status_data["assigned_to"] == DEPT_ROADS
    assert status_data["report_id"] is not None
    assert status_data["id"] == status_data["report_id"]
    assert status_data["location"]["city"] == "Test City"


@pytest.mark.asyncio
async def test_async_report_rejected_when_yolo_finds_no_issue(test_env):
    test_env["monkeypatch"].setattr(
        tasks_module,
        "detect_infrastructure_issue",
        lambda _bytes: DetectionResult(detected_issue=None, confidence=0.12, detections=[]),
    )

    transport = httpx.ASGITransport(app=test_env["app"])
    async with httpx.AsyncClient(transport=transport, base_url="http://test") as client:
        submit_data, status_data = await _submit_and_poll(
            client,
            lat=19.0760,
            lon=72.8777,
            image_bytes=test_env["make_png_bytes"](),
        )
        assert submit_data["status"] == "pending"
        assert status_data["status"] == "rejected"
        assert status_data["report_id"] is None

        super_token = (await _login(client, "admin", "admin123"))["json"]["access_token"]
        reports_resp = await client.get(
            "/admin/reports", headers={"Authorization": f"Bearer {super_token}"}
        )
        assert reports_resp.json() == []


@pytest.mark.asyncio
async def test_geospatial_duplicate_blocked_within_100m(test_env):
    transport = httpx.ASGITransport(app=test_env["app"])
    async with httpx.AsyncClient(transport=transport, base_url="http://test") as client:
        _, first_status = await _submit_and_poll(
            client,
            lat=19.0760,
            lon=72.8777,
            image_bytes=test_env["make_png_bytes"](),
        )
        assert first_status["status"] == "verified"

        # ~45 meters north of first report -> must be blocked as duplicate
        _, dup_status = await _submit_and_poll(
            client,
            lat=19.0764,
            lon=72.8777,
            image_bytes=test_env["make_png_bytes"](),
        )
        assert dup_status["status"] == "duplicate"
        assert dup_status["original_id"] == first_status["report_id"]
        assert dup_status["issue"] == "pothole"


@pytest.mark.asyncio
async def test_geospatial_outside_100m_and_old_reports_allow_new_report(test_env):
    Session = test_env["session_factory"]
    async with Session() as db:
        # Expired report (10 days old) at exact same coordinate should NOT block new report
        db.add(
            Report(
                id="old_rep",
                category="pothole",
                latitude=19.0760,
                longitude=72.8777,
                department=DEPT_ROADS,
                timestamp=datetime.now(timezone.utc).replace(tzinfo=None) - timedelta(days=10),
                status="Submitted",
            )
        )
        await db.commit()

    transport = httpx.ASGITransport(app=test_env["app"])
    async with httpx.AsyncClient(transport=transport, base_url="http://test") as client:
        _, first = await _submit_and_poll(
            client,
            lat=19.0760,
            lon=72.8777,
            image_bytes=test_env["make_png_bytes"](),
        )
        assert first["status"] == "verified"

        # ~330 meters away -> outside 100 m radius, allowed as new verified report
        _, second = await _submit_and_poll(
            client,
            lat=19.0790,
            lon=72.8777,
            image_bytes=test_env["make_png_bytes"](),
        )
        assert second["status"] == "verified"
        assert second["report_id"] != first["report_id"]

        nearby_resp = await client.get(
            "/public/nearby", params={"lat": 19.0760, "lon": 72.8777, "radius": 500}
        )
        assert nearby_resp.status_code == 200
        assert len(nearby_resp.json()) == 3


@pytest.mark.asyncio
async def test_invalid_upload_unknown_job_and_celery_dispatch(test_env):
    transport = httpx.ASGITransport(app=test_env["app"])
    async with httpx.AsyncClient(transport=transport, base_url="http://test") as client:
        bad_upload = await client.post(
            "/report",
            data={"latitude": "19.0", "longitude": "72.8"},
            files={"file": ("not_image.txt", b"not-an-image", "text/plain")},
        )
        assert bad_upload.status_code == 400

        unknown_job = await client.get("/report/status/nonexistent-job-id")
        assert unknown_job.status_code == 404

        # Verify Celery queue dispatch path when TASK_QUEUE_BACKEND=celery
        dispatched = []
        import sys
        import types

        fake_task = types.SimpleNamespace(delay=lambda jid: dispatched.append(jid))
        fake_celery_mod = types.SimpleNamespace(validate_report_job=fake_task)
        test_env["monkeypatch"].setitem(sys.modules, "workers.celery_app", fake_celery_mod)
        test_env["monkeypatch"].setattr(settings, "TASK_QUEUE_BACKEND", "celery")

        celery_submit = await client.post(
            "/report",
            data={"latitude": "19.076", "longitude": "72.877"},
            files={"file": ("pothole.png", test_env["make_png_bytes"](), "image/png")},
        )
        assert celery_submit.status_code == 202
        body = celery_submit.json()
        assert body["queue"] == "celery"
        assert body["status"] == "pending"
        assert dispatched == [body["job_id"]]
