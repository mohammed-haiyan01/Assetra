from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session
from ..database import get_db
from ..models import TimeActivity
from ..schemas import TimeActivityCreate, TimeActivityUpdate, TimeROIDashboardResponse
from ..services.time_roi_engine import SEED_TIME_ACTIVITIES, compute_time_roi_dashboard

router = APIRouter(prefix="/api/time-roi", tags=["time-roi"])


def _build_dashboard(db: Session) -> dict:
    rows = db.query(TimeActivity).order_by(TimeActivity.id.asc()).all()
    return compute_time_roi_dashboard(rows)


@router.get("", response_model=TimeROIDashboardResponse)
def get_time_roi_dashboard(db: Session = Depends(get_db)):
    return _build_dashboard(db)


@router.post("/activities", response_model=TimeROIDashboardResponse)
def create_time_activity(payload: TimeActivityCreate, db: Session = Depends(get_db)):
    default_color = "#10B981" if payload.output_count > 0 else "#64748B"
    activity = TimeActivity(
        name=payload.name.strip(),
        hours=float(payload.hours),
        output_count=float(payload.output_count),
        output_unit=payload.output_unit.strip() or "tasks",
        is_productive=bool(payload.output_count > 0),
        color=payload.color or default_color,
    )
    db.add(activity)
    db.commit()
    return _build_dashboard(db)


@router.put("/activities/{activity_id}", response_model=TimeROIDashboardResponse)
def update_time_activity(
    activity_id: int, payload: TimeActivityUpdate, db: Session = Depends(get_db)
):
    activity = db.query(TimeActivity).filter(TimeActivity.id == activity_id).first()
    if not activity:
        raise HTTPException(status_code=404, detail=f"Activity {activity_id} not found")

    if payload.name is not None:
        activity.name = payload.name.strip()
    if payload.hours is not None:
        activity.hours = float(payload.hours)
    if payload.output_count is not None:
        activity.output_count = float(payload.output_count)
        activity.is_productive = bool(activity.output_count > 0)
    if payload.output_unit is not None:
        activity.output_unit = payload.output_unit.strip() or "output"
    if payload.color is not None:
        activity.color = payload.color

    db.commit()
    return _build_dashboard(db)


@router.delete("/activities/{activity_id}", response_model=TimeROIDashboardResponse)
def delete_time_activity(activity_id: int, db: Session = Depends(get_db)):
    activity = db.query(TimeActivity).filter(TimeActivity.id == activity_id).first()
    if not activity:
        raise HTTPException(status_code=404, detail=f"Activity {activity_id} not found")

    db.delete(activity)
    db.commit()
    return _build_dashboard(db)


@router.post("/reset", response_model=TimeROIDashboardResponse)
def reset_time_activities(db: Session = Depends(get_db)):
    db.query(TimeActivity).delete()
    for item in SEED_TIME_ACTIVITIES:
        db.add(
            TimeActivity(
                name=item["name"],
                hours=item["hours"],
                output_count=item["output_count"],
                output_unit=item["output_unit"],
                is_productive=bool(item["output_count"] > 0),
                color=item["color"],
            )
        )
    db.commit()
    return _build_dashboard(db)
