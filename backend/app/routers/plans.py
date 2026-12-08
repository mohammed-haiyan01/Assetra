import asyncio
import json
import time as pytime
from typing import Any, Dict, List, Optional

from fastapi import APIRouter, Depends, HTTPException
from fastapi.responses import StreamingResponse
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from ..config.plan_rules import (
    CRYPTO_MAX_PCT_BY_RISK,
    EDUCATIONAL_DISCLAIMER,
    SINGLE_ASSET_CAP_PCT,
    TARGET_ALLOCATION_RULES,
)
from ..database import SessionLocal, get_db
from ..models import SavedPlan
from ..services.plan_engine import generate_personalized_plan, recalculate_personalized_plan

router = APIRouter(prefix="/api/plans", tags=["Personalized Plan"])


class PlanGenerateRequest(BaseModel):
    amount_inr: float = Field(..., description="Virtual rupee amount (>= 1000)")
    risk_level: str = Field(..., description="Low, Moderate, or High")
    years: int = Field(..., description="Horizon in years (1 to 10)")
    seed: int = 42
    use_llm_rephrase: bool = False


class PlanEditItem(BaseModel):
    symbol: str
    weight_pct: float = Field(..., ge=0.0, le=100.0)


class PlanRecalculateRequest(BaseModel):
    amount_inr: float
    risk_level: str
    years: int
    items: List[PlanEditItem]
    action: str = "reweight"  # remove | swap | add | reweight
    target_symbol: Optional[str] = None
    replacement_symbol: Optional[str] = None
    replacement_weight_pct: float = 10.0
    seed: int = 42
    use_llm_rephrase: bool = False


class PlanSaveRequest(BaseModel):
    name: str = Field(..., min_length=1, max_length=140)
    amount_inr: float
    risk_level: str
    years: int
    original_plan: Dict[str, Any]
    edited_plan: Optional[Dict[str, Any]] = None


def _serialize_saved_plan(row: SavedPlan) -> Dict[str, Any]:
    orig = json.loads(row.original_plan_json)
    edited = json.loads(row.edited_plan_json) if row.edited_plan_json else None
    return {
        "id": row.id,
        "name": row.name,
        "amount_inr": row.amount_inr,
        "risk_level": row.risk_level,
        "years": row.years,
        "original_plan": orig,
        "edited_plan": edited,
        "created_at": row.created_at.isoformat() if row.created_at else None,
        "updated_at": row.updated_at.isoformat() if row.updated_at else None,
    }


@router.get("/rules")
def get_plan_rules():
    return {
        "single_asset_cap_pct": SINGLE_ASSET_CAP_PCT,
        "crypto_max_pct_by_risk": CRYPTO_MAX_PCT_BY_RISK,
        "target_allocation_rules": TARGET_ALLOCATION_RULES,
        "disclaimer": EDUCATIONAL_DISCLAIMER,
    }


@router.post("/generate")
def generate_plan_endpoint(payload: PlanGenerateRequest, db: Session = Depends(get_db)):
    plan = generate_personalized_plan(
        db=db,
        amount_inr=payload.amount_inr,
        risk_level=payload.risk_level,
        years=payload.years,
        seed=payload.seed,
        use_llm_rephrase=payload.use_llm_rephrase,
    )
    return {"plan": plan}


@router.post("/generate/stream")
async def stream_generate_plan_endpoint(payload: PlanGenerateRequest):
    """
    Streams real-time SSE stage completion events (`validating`, `mix`, `comparing`,
    `caps`, `outcomes`, `reasons`) directly from `generate_personalized_plan` followed
    by `complete` with the final plan payload and real elapsed stage timings.
    """
    loop = asyncio.get_running_loop()
    queue: asyncio.Queue = asyncio.Queue()
    t0 = pytime.perf_counter()
    stage_timings: List[Dict[str, Any]] = []

    def emit_stage(stage_id: str, detail: str) -> None:
        elapsed_ms = round((pytime.perf_counter() - t0) * 1000.0, 2)
        ev = {"stage": stage_id, "detail": detail, "elapsed_ms": elapsed_ms}
        stage_timings.append(ev)
        if not loop.is_closed():
            loop.call_soon_threadsafe(queue.put_nowait, ("stage", ev))

    def worker() -> None:
        db = SessionLocal()
        try:
            plan = generate_personalized_plan(
                db=db,
                amount_inr=payload.amount_inr,
                risk_level=payload.risk_level,
                years=payload.years,
                seed=payload.seed,
                use_llm_rephrase=payload.use_llm_rephrase,
                on_stage=emit_stage,
            )
            if not loop.is_closed():
                loop.call_soon_threadsafe(
                    queue.put_nowait,
                    ("complete", {"plan": plan, "stage_timings": stage_timings}),
                )
        except HTTPException as exc:
            if not loop.is_closed():
                loop.call_soon_threadsafe(queue.put_nowait, ("error", {"detail": str(exc.detail)}))
        except Exception:
            if not loop.is_closed():
                loop.call_soon_threadsafe(
                    queue.put_nowait,
                    ("error", {"detail": "Unable to build your plan right now. Please try again."}),
                )
        finally:
            db.close()

    async def event_stream():
        task = asyncio.create_task(asyncio.to_thread(worker))
        try:
            while True:
                kind, data = await queue.get()
                yield f"event: {kind}\ndata: {json.dumps(data)}\n\n"
                if kind in ("complete", "error"):
                    break
        finally:
            await task

    return StreamingResponse(
        event_stream(),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache",
            "Connection": "keep-alive",
            "X-Accel-Buffering": "no",
        },
    )


@router.post("/recalculate")
def recalculate_plan_endpoint(payload: PlanRecalculateRequest, db: Session = Depends(get_db)):
    plan = recalculate_personalized_plan(
        db=db,
        amount_inr=payload.amount_inr,
        risk_level=payload.risk_level,
        years=payload.years,
        items=[it.model_dump() for it in payload.items],
        action=payload.action,
        target_symbol=payload.target_symbol,
        replacement_symbol=payload.replacement_symbol,
        replacement_weight_pct=payload.replacement_weight_pct,
        seed=payload.seed,
        use_llm_rephrase=payload.use_llm_rephrase,
    )
    return {"plan": plan}


@router.get("")
def list_saved_plans(db: Session = Depends(get_db)):
    rows = db.query(SavedPlan).order_by(SavedPlan.id.desc()).all()
    return [_serialize_saved_plan(r) for r in rows]


@router.post("")
def save_plan(payload: PlanSaveRequest, db: Session = Depends(get_db)):
    row = SavedPlan(
        name=payload.name.strip(),
        amount_inr=float(payload.amount_inr),
        risk_level=payload.risk_level,
        years=int(payload.years),
        original_plan_json=json.dumps(payload.original_plan),
        edited_plan_json=json.dumps(payload.edited_plan) if payload.edited_plan else None,
    )
    db.add(row)
    db.commit()
    db.refresh(row)
    return _serialize_saved_plan(row)


@router.get("/{plan_id}")
def get_saved_plan(plan_id: int, db: Session = Depends(get_db)):
    row = db.query(SavedPlan).filter(SavedPlan.id == plan_id).first()
    if not row:
        raise HTTPException(status_code=404, detail="Saved plan not found.")
    return _serialize_saved_plan(row)


@router.delete("/{plan_id}")
def delete_saved_plan(plan_id: int, db: Session = Depends(get_db)):
    row = db.query(SavedPlan).filter(SavedPlan.id == plan_id).first()
    if not row:
        raise HTTPException(status_code=404, detail="Saved plan not found.")
    db.delete(row)
    db.commit()
    return {"status": "deleted", "id": plan_id}
