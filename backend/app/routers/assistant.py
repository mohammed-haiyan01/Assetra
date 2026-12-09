import asyncio
import json
from datetime import datetime
from typing import Any, Dict, List, Optional
from fastapi import APIRouter, Depends, HTTPException, Request
from fastapi.responses import StreamingResponse
from sqlalchemy.orm import Session
from ..database import SessionLocal, get_db
from ..models import AIConversation, AIMessage, Asset, TimeActivity, VirtualPortfolio
from ..schemas import (
    AIChatRequest,
    AIChatResponse,
    AIConversationDetail,
    AIConversationSummary,
    AIMessageItem,
)
from ..services import ai_advisor
from ..services.ai_advisor import (
    MAX_HISTORY_MESSAGES,
    MAX_MESSAGE_LENGTH,
    MOCK_OPENROUTER_MODEL,
    REQUIRED_CLOSING,
    answer_financial_query,
    check_rate_limit,
    stream_financial_query,
)
from ..services.time_roi_engine import compute_time_roi_dashboard
from .simulations import format_simulation_response

router = APIRouter(prefix="/api/assistant", tags=["AI Financial Assistant"])

_LOCAL_TEST_HOSTS = {"127.0.0.1", "::1", "localhost", "testclient"}


def _resolve_local_mock_ai_mode(request: Request) -> Optional[str]:
    """Honor deterministic test-mock AI headers only for local loopback / testclient requests."""
    client_host = request.client.host if request.client else ""
    if client_host not in _LOCAL_TEST_HOSTS:
        return None
    mode = (request.headers.get("x-assetra-mock-ai") or "").strip().lower()
    if mode in {"mock", "429"}:
        return mode
    return None


def _safe_json_list(raw: Optional[str]) -> List[str]:
    if not raw:
        return []
    try:
        parsed = json.loads(raw)
        return parsed if isinstance(parsed, list) else []
    except Exception:
        return []


def _format_conversation_detail(conv: AIConversation) -> AIConversationDetail:
    configured_model = ai_advisor.get_openrouter_model() or None
    items = [
        AIMessageItem(
            id=m.id,
            role=m.role,
            content=m.content,
            mode=m.mode or "offline",
            provider="OpenRouter" if (m.mode == "openrouter") else "offline",
            model=(configured_model or MOCK_OPENROUTER_MODEL) if (m.mode == "openrouter") else None,
            concepts=_safe_json_list(m.concepts_json),
            followups=_safe_json_list(m.followups_json),
            created_at=m.created_at,
        )
        for m in conv.messages
    ]
    return AIConversationDetail(
        id=conv.id,
        title=conv.title,
        messages=items,
        created_at=conv.created_at,
        updated_at=conv.updated_at,
    )


def _resolve_grounding_data(
    db: Session, payload: AIChatRequest
) -> tuple[Optional[Dict[str, Any]], Optional[Dict[str, Any]], Dict[str, Dict[str, Any]]]:
    """Resolve active portfolio (synced with Dashboard SQLite calculations), asset catalog descriptions, and Time ROI."""
    all_assets = db.query(Asset).all()
    asset_catalog: Dict[str, Dict[str, Any]] = {
        a.symbol: {
            "symbol": a.symbol,
            "name": a.name,
            "category": a.category,
            "currency": a.currency,
            "current_price": a.current_price,
            "market_calendar": a.market_calendar,
            "trading_days_per_year": a.trading_days_per_year,
            "risk_level": a.risk_level,
            "description": a.description,
        }
        for a in all_assets
    }

    raw_ctx = payload.portfolio_context if isinstance(payload.portfolio_context, dict) else None
    target_id = payload.portfolio_id or (raw_ctx.get("id") if raw_ctx else None)

    portfolio_ctx: Optional[Dict[str, Any]] = None
    if target_id or raw_ctx is None:
        target_portfolio = None
        if target_id:
            target_portfolio = (
                db.query(VirtualPortfolio)
                .filter(VirtualPortfolio.id == target_id)
                .first()
            )
        if target_portfolio is None:
            target_portfolio = (
                db.query(VirtualPortfolio)
                .order_by(VirtualPortfolio.created_at.desc(), VirtualPortfolio.id.desc())
                .first()
            )
        if target_portfolio is not None:
            sim_resp = format_simulation_response(target_portfolio, db)
            portfolio_ctx = sim_resp.model_dump()
            if raw_ctx and raw_ctx.get("todays_value") is not None:
                portfolio_ctx["todays_value"] = raw_ctx.get("todays_value")
    else:
        portfolio_ctx = dict(raw_ctx)

    if portfolio_ctx and isinstance(portfolio_ctx.get("allocations"), list):
        enriched_allocs = []
        for alloc in portfolio_ctx["allocations"]:
            item = dict(alloc)
            sym = item.get("symbol")
            if sym and sym in asset_catalog:
                cat_entry = asset_catalog[sym]
                item.setdefault("name", cat_entry["name"])
                item["description"] = cat_entry["description"]
                item.setdefault("market_calendar", cat_entry["market_calendar"])
            enriched_allocs.append(item)
        portfolio_ctx["allocations"] = enriched_allocs

    time_rows = db.query(TimeActivity).order_by(TimeActivity.id.asc()).all()
    time_roi_ctx = compute_time_roi_dashboard(time_rows) if time_rows else None
    return portfolio_ctx, time_roi_ctx, asset_catalog


def _prepare_turn(
    request: Request, payload: AIChatRequest, db: Session
) -> tuple[str, int, List[Dict[str, str]], Optional[Dict[str, Any]], Optional[Dict[str, Any]], Dict[str, Dict[str, Any]]]:
    """Validate limits, check rate limit, persist user message, and return prior capped history."""
    question = (payload.question or "").strip()
    if not question:
        raise HTTPException(status_code=400, detail="Please enter a question before sending.")
    if len(question) > MAX_MESSAGE_LENGTH:
        raise HTTPException(
            status_code=400,
            detail=f"Message exceeds maximum allowed length of {MAX_MESSAGE_LENGTH} characters ({len(question)} given).",
        )

    client_key = request.client.host if request.client else "default"
    if not check_rate_limit(client_key):
        raise HTTPException(
            status_code=429,
            detail="Rate limit reached (max 15 messages per minute). Please wait a moment before sending another question.",
        )

    conv = None
    if payload.conversation_id is not None:
        conv = (
            db.query(AIConversation)
            .filter(AIConversation.id == payload.conversation_id)
            .first()
        )
    if conv is None:
        title = question[:60] + ("..." if len(question) > 60 else "")
        conv = AIConversation(title=title)
        db.add(conv)
        db.flush()
    elif conv.title == "New Conversation" or not conv.title:
        conv.title = question[:60] + ("..." if len(question) > 60 else "")

    prior_msgs = (
        db.query(AIMessage)
        .filter(AIMessage.conversation_id == conv.id)
        .order_by(AIMessage.id.asc())
        .all()
    )
    history = [
        {"role": m.role, "content": m.content}
        for m in prior_msgs[-MAX_HISTORY_MESSAGES:]
    ]

    user_msg = AIMessage(
        conversation_id=conv.id,
        role="user",
        content=question,
        mode="user",
    )
    db.add(user_msg)
    conv.updated_at = datetime.utcnow()
    db.commit()

    portfolio_ctx, time_roi_ctx, asset_catalog = _resolve_grounding_data(db, payload)
    return question, conv.id, history, portfolio_ctx, time_roi_ctx, asset_catalog


def _save_assistant_message(
    conversation_id: int,
    content: str,
    mode: str,
    concepts: List[str],
    followups: List[str],
) -> None:
    db = SessionLocal()
    try:
        conv = (
            db.query(AIConversation)
            .filter(AIConversation.id == conversation_id)
            .first()
        )
        if conv:
            conv.updated_at = datetime.utcnow()
        msg = AIMessage(
            conversation_id=conversation_id,
            role="assistant",
            content=content,
            mode=mode,
            concepts_json=json.dumps(concepts or []),
            followups_json=json.dumps(followups or []),
        )
        db.add(msg)
        db.commit()
    finally:
        db.close()


@router.get("/status")
def assistant_status(request: Request):
    mock_mode = _resolve_local_mock_ai_mode(request)
    has_key = bool(ai_advisor.get_openrouter_api_key())
    model_name = ai_advisor.get_openrouter_model()
    if mock_mode in {"mock", "429"}:
        eff_model = model_name or MOCK_OPENROUTER_MODEL
        return {
            "provider": "OpenRouter",
            "model": eff_model,
            "configured": True,
            "openrouter_key_present": has_key,
            "openrouter_model": eff_model,
            "fallback_hint": f"Mocked OpenRouter active ({eff_model}) for automated browser verification.",
        }
    configured = bool(has_key and model_name)
    return {
        "provider": "OpenRouter" if configured else "offline",
        "model": model_name if configured else None,
        "configured": configured,
        "openrouter_key_present": has_key,
        "openrouter_model": model_name,
        "fallback_hint": (
            f"OpenRouter active ({model_name}); if any response falls back to Offline mode, the upstream model was unavailable or rate-limited."
            if configured
            else (
                "OPENROUTER_API_KEY is set, but OPENROUTER_MODEL is empty in backend/.env; running in built-in Offline mode."
                if has_key and not model_name
                else "No OPENROUTER_API_KEY and OPENROUTER_MODEL set in backend/.env; running in built-in Offline mode."
            )
        ),
    }


@router.get("/conversations", response_model=List[AIConversationSummary])
def list_conversations(db: Session = Depends(get_db)):
    convs = (
        db.query(AIConversation)
        .order_by(AIConversation.updated_at.desc(), AIConversation.id.desc())
        .limit(20)
        .all()
    )
    return [
        AIConversationSummary(
            id=c.id,
            title=c.title,
            message_count=len(c.messages),
            created_at=c.created_at,
            updated_at=c.updated_at,
        )
        for c in convs
    ]


@router.post("/conversations", response_model=AIConversationDetail)
def create_conversation(db: Session = Depends(get_db)):
    conv = AIConversation(title="New Conversation")
    db.add(conv)
    db.commit()
    db.refresh(conv)
    return _format_conversation_detail(conv)


@router.get("/conversations/{conversation_id}", response_model=AIConversationDetail)
def get_conversation(conversation_id: int, db: Session = Depends(get_db)):
    conv = db.query(AIConversation).filter(AIConversation.id == conversation_id).first()
    if not conv:
        raise HTTPException(status_code=404, detail="Conversation not found")
    return _format_conversation_detail(conv)


@router.delete("/conversations")
def delete_all_conversations(db: Session = Depends(get_db)):
    """Delete every saved conversation and its messages from SQLite."""
    convs = db.query(AIConversation).all()
    count = len(convs)
    for conv in convs:
        db.delete(conv)
    db.commit()
    return {"status": "deleted_all", "deleted_count": count}


@router.delete("/conversations/{conversation_id}")
def delete_conversation(conversation_id: int, db: Session = Depends(get_db)):
    conv = db.query(AIConversation).filter(AIConversation.id == conversation_id).first()
    if not conv:
        raise HTTPException(status_code=404, detail="Conversation not found")
    db.delete(conv)
    db.commit()
    return {"status": "deleted", "id": conversation_id}


@router.post("/chat", response_model=AIChatResponse)
async def chat_with_assistant(
    request: Request, payload: AIChatRequest, db: Session = Depends(get_db)
):
    mock_mode = _resolve_local_mock_ai_mode(request)
    question, conv_id, history, portfolio_ctx, time_roi_ctx, asset_catalog = _prepare_turn(
        request, payload, db
    )
    result = await answer_financial_query(
        question=question,
        portfolio_ctx=portfolio_ctx,
        scenario_ctx=payload.scenario_context,
        asset_ctx=payload.asset_context,
        time_roi_ctx=time_roi_ctx,
        history=history,
        asset_catalog=asset_catalog,
        mock_mode=mock_mode,
    )
    answer = result.get("answer", "")
    mode = result.get("mode", "offline")
    provider = result.get("provider", "OpenRouter" if mode == "openrouter" else "offline")
    model_name = result.get("model")
    concepts = result.get("educational_concepts", [])
    followups = result.get("suggested_followups", [])

    _save_assistant_message(conv_id, answer, mode, concepts, followups)

    return AIChatResponse(
        conversation_id=conv_id,
        answer=answer,
        mode=mode,
        provider=provider,
        model=model_name,
        educational_concepts=concepts,
        suggested_followups=followups,
        disclaimer=REQUIRED_CLOSING,
    )


@router.post("/stream")
async def stream_chat_with_assistant(
    request: Request, payload: AIChatRequest, db: Session = Depends(get_db)
):
    mock_mode = _resolve_local_mock_ai_mode(request)
    question, conv_id, history, portfolio_ctx, time_roi_ctx, asset_catalog = _prepare_turn(
        request, payload, db
    )

    async def event_generator():
        accumulated = ""
        mode = "offline"
        provider = "offline"
        model_name: Optional[str] = None
        concepts: List[str] = []
        followups: List[str] = []
        saved = False

        try:
            async for ev in stream_financial_query(
                question=question,
                portfolio_ctx=portfolio_ctx,
                scenario_ctx=payload.scenario_context,
                asset_ctx=payload.asset_context,
                time_roi_ctx=time_roi_ctx,
                history=history,
                asset_catalog=asset_catalog,
                mock_mode=mock_mode,
            ):
                ev_type = ev.get("type")
                if ev_type == "meta":
                    mode = ev.get("mode", "offline")
                    provider = ev.get("provider", "OpenRouter" if mode == "openrouter" else "offline")
                    model_name = ev.get("model")
                    concepts = ev.get("concepts", [])
                    followups = ev.get("followups", [])
                    out = {
                        "type": "meta",
                        "conversation_id": conv_id,
                        "mode": mode,
                        "provider": provider,
                        "model": model_name,
                        "concepts": concepts,
                        "followups": followups,
                    }
                    yield f"data: {json.dumps(out)}\n\n"
                elif ev_type == "chunk":
                    piece = ev.get("text", "")
                    accumulated += piece
                    yield f"data: {json.dumps({'type': 'chunk', 'text': piece})}\n\n"
                elif ev_type == "done":
                    final_answer = ev.get("answer", accumulated)
                    mode = ev.get("mode", mode)
                    provider = ev.get("provider", provider)
                    model_name = ev.get("model", model_name)
                    concepts = ev.get("concepts", concepts)
                    followups = ev.get("followups", followups)
                    _save_assistant_message(conv_id, final_answer, mode, concepts, followups)
                    saved = True
                    done_out = {
                        "type": "done",
                        "conversation_id": conv_id,
                        "mode": mode,
                        "provider": provider,
                        "model": model_name,
                        "answer": final_answer,
                        "concepts": concepts,
                        "followups": followups,
                    }
                    yield f"data: {json.dumps(done_out)}\n\n"
        except asyncio.CancelledError:
            if not saved and accumulated.strip():
                _save_assistant_message(conv_id, accumulated.strip(), mode, concepts, followups)
            raise

    return StreamingResponse(
        event_generator(),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache",
            "Connection": "keep-alive",
            "X-Accel-Buffering": "no",
        },
    )
