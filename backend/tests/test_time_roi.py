import os
import sys
import asyncio
import httpx

BACKEND_DIR = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
if BACKEND_DIR not in sys.path:
    sys.path.insert(0, BACKEND_DIR)

from app.main import app, on_startup
from app.services.time_roi_engine import (
    SEED_TIME_ACTIVITIES,
    TIME_ROI_DISCLAIMER,
    compute_output_per_hour,
    compute_time_roi_dashboard,
    compute_time_shares_pct,
)

on_startup()


def _req(method: str, path: str, **kwargs) -> httpx.Response:
    async def _do():
        transport = httpx.ASGITransport(app=app)
        async with httpx.AsyncClient(transport=transport, base_url="http://testserver") as ac:
            return await ac.request(method, path, **kwargs)

    return asyncio.run(_do())


def test_hand_output_per_hour_calculations():
    """Verify output per hour matches exact hand-calculated values for all 5 seed activities and zero edge case."""
    assert compute_output_per_hour(10.0, 8.0) == 0.8    # Coding: 8 tasks / 10h = 0.8
    assert compute_output_per_hour(6.0, 4.0) == 0.67    # Learning: 4 topics / 6h = 0.6667 -> 0.67
    assert compute_output_per_hour(8.0, 2.0) == 0.25    # Meetings: 2 tasks / 8h = 0.25
    assert compute_output_per_hour(7.0, 0.0) == 0.0     # Social Media: 0 / 7h = 0.0
    assert compute_output_per_hour(5.0, 0.0) == 0.0     # Entertainment: 0 / 5h = 0.0
    assert compute_output_per_hour(0.0, 5.0) == 0.0     # Zero-hour safeguard


def test_hand_time_roi_pct_and_totals_seed_data():
    """Verify 36h total, 24h productive, 66.7% Time ROI, and exact shares adding to 100.0%."""
    result = compute_time_roi_dashboard(SEED_TIME_ACTIVITIES)
    s = result["summary"]

    assert s["total_hours"] == 36.0
    assert s["productive_hours"] == 24.0
    assert s["non_productive_hours"] == 12.0
    assert s["time_roi_pct"] == 66.7
    assert s["total_output"] == 14.0
    assert s["disclaimer"] == TIME_ROI_DISCLAIMER

    acts = {a["name"]: a for a in result["activities"]}
    assert acts["Coding"]["output_per_hour"] == 0.8
    assert acts["Learning"]["output_per_hour"] == 0.67
    assert acts["Meetings"]["output_per_hour"] == 0.25
    assert acts["Social Media"]["output_per_hour"] == 0.0
    assert acts["Entertainment"]["output_per_hour"] == 0.0

    assert acts["Coding"]["time_share_pct"] == 27.78
    assert acts["Learning"]["time_share_pct"] == 16.67
    assert acts["Meetings"]["time_share_pct"] == 22.22
    assert acts["Social Media"]["time_share_pct"] == 19.44
    assert acts["Entertainment"]["time_share_pct"] == 13.89

    total_pct = round(sum(a["time_share_pct"] for a in result["activities"]), 4)
    assert total_pct == 100.0

    # AI Insight mentions Coding highest output and Meetings 22% share
    insight = result["ai_insight"]
    assert "Coding" in insight
    assert "Meetings" in insight
    assert "22%" in insight


def test_percentages_always_sum_to_100_on_custom_datasets():
    """Hand-made equal-thirds and uneven datasets must always sum to exactly 100.0%."""
    shares_thirds = compute_time_shares_pct([1.0, 1.0, 1.0])
    assert round(sum(shares_thirds), 4) == 100.0

    custom = [
        {"id": 1, "name": "Deep Work", "hours": 3.0, "output_count": 6.0, "output_unit": "tasks"},
        {"id": 2, "name": "Review", "hours": 3.0, "output_count": 3.0, "output_unit": "PRs"},
        {"id": 3, "name": "Break", "hours": 3.0, "output_count": 0.0, "output_unit": "output"},
    ]
    res = compute_time_roi_dashboard(custom)
    assert res["summary"]["total_hours"] == 9.0
    assert res["summary"]["productive_hours"] == 6.0
    assert res["summary"]["time_roi_pct"] == 66.7
    assert round(sum(a["time_share_pct"] for a in res["activities"]), 4) == 100.0


def test_time_roi_sqlite_crud_recalculation():
    """Verify GET, POST, PUT, DELETE persist to SQLite and recalculate all totals, Time ROI %, and percentages."""
    # Ensure clean baseline via reset
    r_reset = _req("POST", "/api/time-roi/reset")
    assert r_reset.status_code == 200
    base = r_reset.json()
    assert base["summary"]["total_hours"] == 36.0
    assert base["summary"]["productive_hours"] == 24.0
    assert base["summary"]["time_roi_pct"] == 66.7

    # 1. Add Research: 4h, 4 papers -> total 40h, productive 28h, ROI = 28/40 = 70.0%
    r_add = _req(
        "POST",
        "/api/time-roi/activities",
        json={"name": "Research", "hours": 4.0, "output_count": 4.0, "output_unit": "papers"},
    )
    assert r_add.status_code == 200
    added = r_add.json()
    assert added["summary"]["total_hours"] == 40.0
    assert added["summary"]["productive_hours"] == 28.0
    assert added["summary"]["time_roi_pct"] == 70.0
    assert round(sum(a["time_share_pct"] for a in added["activities"]), 4) == 100.0

    research_item = next(a for a in added["activities"] if a["name"] == "Research")
    assert research_item["output_per_hour"] == 1.0
    assert research_item["is_productive"] is True
    item_id = research_item["id"]

    # 2. Edit Research -> 8h, 0 output -> total 44h, productive 24h, ROI = 24/44 = 54.5%
    r_edit = _req(
        "PUT",
        f"/api/time-roi/activities/{item_id}",
        json={"hours": 8.0, "output_count": 0.0, "output_unit": "output"},
    )
    assert r_edit.status_code == 200
    edited = r_edit.json()
    assert edited["summary"]["total_hours"] == 44.0
    assert edited["summary"]["productive_hours"] == 24.0
    assert edited["summary"]["time_roi_pct"] == 54.5
    assert round(sum(a["time_share_pct"] for a in edited["activities"]), 4) == 100.0
    edited_item = next(a for a in edited["activities"] if a["id"] == item_id)
    assert edited_item["output_per_hour"] == 0.0
    assert edited_item["is_productive"] is False

    # 3. Verify persisted via fresh GET
    r_get = _req("GET", "/api/time-roi")
    assert r_get.status_code == 200
    assert r_get.json()["summary"]["total_hours"] == 44.0

    # 4. Delete Research -> back to 36h, 24h, 66.7%
    r_del = _req("DELETE", f"/api/time-roi/activities/{item_id}")
    assert r_del.status_code == 200
    deleted = r_del.json()
    assert deleted["summary"]["total_hours"] == 36.0
    assert deleted["summary"]["productive_hours"] == 24.0
    assert deleted["summary"]["time_roi_pct"] == 66.7
    assert round(sum(a["time_share_pct"] for a in deleted["activities"]), 4) == 100.0
