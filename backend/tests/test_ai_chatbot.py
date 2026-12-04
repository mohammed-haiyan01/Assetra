import os
import sys
import json
import asyncio
import httpx
import pytest

BACKEND_DIR = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
if BACKEND_DIR not in sys.path:
    sys.path.insert(0, BACKEND_DIR)

from app.main import app, on_startup
from app.services import ai_advisor

on_startup()


@pytest.fixture(autouse=True)
def _clean_rate_limits():
    ai_advisor.reset_rate_limiter()
    yield
    ai_advisor.reset_rate_limiter()


def _req(method: str, path: str, **kwargs) -> httpx.Response:
    async def _do():
        transport = httpx.ASGITransport(app=app)
        async with httpx.AsyncClient(transport=transport, base_url="http://testserver") as ac:
            return await ac.request(method, path, **kwargs)

    return asyncio.run(_do())


def test_01_missing_key_offline_fallback_and_grounding(monkeypatch):
    """When GEMINI_API_KEY is missing, fall back smoothly to Offline mode grounded in portfolio & Time ROI metrics."""
    monkeypatch.setattr(ai_advisor, "get_gemini_api_key", lambda: "")

    r = _req(
        "POST",
        "/api/assistant/chat",
        json={"question": "Why is my portfolio considered risky and how is my Time ROI?"},
    )
    assert r.status_code == 200
    data = r.json()
    assert data["mode"] == "offline"
    assert data["conversation_id"] is not None
    assert data["answer"].endswith(ai_advisor.REQUIRED_CLOSING)
    # Grounded in real active portfolio metrics
    assert "Volatility" in data["answer"]
    assert "Sharpe" in data["answer"]

    # Clean up test conversation
    _req("DELETE", f"/api/assistant/conversations/{data['conversation_id']}")


def test_02_followup_history_sqlite_persistence_and_new_chat(monkeypatch):
    """Follow-up question 'why is that risky?' resolves prior crypto turn from SQLite history."""
    monkeypatch.setattr(ai_advisor, "get_gemini_api_key", lambda: "")

    r_new = _req("POST", "/api/assistant/conversations")
    assert r_new.status_code == 200
    conv_id = r_new.json()["id"]

    r1 = _req(
        "POST",
        "/api/assistant/chat",
        json={
            "conversation_id": conv_id,
            "question": "Explain cryptocurrency volatility",
        },
    )
    assert r1.status_code == 200

    r2 = _req(
        "POST",
        "/api/assistant/chat",
        json={
            "conversation_id": conv_id,
            "question": "Why is that risky?",
        },
    )
    assert r2.status_code == 200
    ans2 = r2.json()["answer"]
    assert "crypto" in ans2.lower() or "365" in ans2 or "70%" in ans2
    assert ans2.endswith(ai_advisor.REQUIRED_CLOSING)

    r_hist = _req("GET", f"/api/assistant/conversations/{conv_id}")
    assert r_hist.status_code == 200
    msgs = r_hist.json()["messages"]
    assert len(msgs) == 4
    assert [m["role"] for m in msgs] == ["user", "assistant", "user", "assistant"]

    r_list = _req("GET", "/api/assistant/conversations")
    assert r_list.status_code == 200
    assert any(c["id"] == conv_id for c in r_list.json())

    _req("DELETE", f"/api/assistant/conversations/{conv_id}")


def test_03_mocked_gemini_sends_grounding_and_caps_history(monkeypatch):
    """Mock Gemini POST call and verify portfolio numbers, Time ROI metrics, system rules & capped history."""
    monkeypatch.setattr(ai_advisor, "get_gemini_api_key", lambda: "mock-gemini-key-123")
    captured_payloads = []

    class _MockResponse:
        status_code = 200
        text = "ok"

        def json(self):
            return {
                "candidates": [
                    {
                        "content": {
                            "parts": [
                                {
                                    "text": "Based on your active portfolio metrics, one factor to evaluate is volatility relative to Sharpe ratio."
                                }
                            ]
                        }
                    }
                ]
            }

    async def _mock_post(self, url, **kwargs):
        captured_payloads.append({"url": url, "json": kwargs.get("json")})
        return _MockResponse()

    monkeypatch.setattr(httpx.AsyncClient, "post", _mock_post)

    # Create conversation and seed 12 prior messages (6 turns) > MAX_HISTORY_MESSAGES (10)
    r_new = _req("POST", "/api/assistant/conversations")
    conv_id = r_new.json()["id"]
    from app.database import SessionLocal
    from app.models import AIMessage

    db = SessionLocal()
    try:
        for i in range(6):
            db.add(AIMessage(conversation_id=conv_id, role="user", content=f"Old Q{i}", mode="user"))
            db.add(AIMessage(conversation_id=conv_id, role="assistant", content=f"Old A{i}", mode="gemini"))
        db.commit()
    finally:
        db.close()

    r = _req(
        "POST",
        "/api/assistant/chat",
        json={
            "conversation_id": conv_id,
            "question": "What factor affects my portfolio Sharpe and Time ROI?",
        },
    )
    assert r.status_code == 200
    data = r.json()
    assert data["mode"] == "gemini"
    assert data["answer"].endswith(ai_advisor.REQUIRED_CLOSING)

    assert len(captured_payloads) == 1
    sent = captured_payloads[0]["json"]
    sys_text = sent["system_instruction"]["parts"][0]["text"]
    # Verify portfolio metrics & Time ROI metrics are grounded in prompt
    assert "annualized_volatility" in sys_text
    assert "var_95" in sys_text
    assert "sharpe_ratio" in sys_text
    assert "max_drawdown" in sys_text
    assert "herfindahl_index" in sys_text
    assert "time_roi_pct" in sys_text
    assert "Coding" in sys_text
    # Verify history window limit: <= MAX_HISTORY_MESSAGES prior messages + 1 current turn
    assert len(sent["contents"]) == ai_advisor.MAX_HISTORY_MESSAGES + 1
    assert sent["contents"][0]["parts"][0]["text"] == "Old Q1"

    _req("DELETE", f"/api/assistant/conversations/{conv_id}")


def test_04_gemini_quota_429_falls_back_cleanly_without_raw_error(monkeypatch):
    """When Gemini returns 429 quota exceeded, fall back silently to Offline mode without exposing raw errors."""
    monkeypatch.setattr(ai_advisor, "get_gemini_api_key", lambda: "mock-gemini-key-123")

    class _QuotaErrorResp:
        status_code = 429
        text = "RESOURCE_EXHAUSTED: raw internal quota error traceback"

    async def _mock_post_err(self, url, **kwargs):
        return _QuotaErrorResp()

    monkeypatch.setattr(httpx.AsyncClient, "post", _mock_post_err)

    r = _req("POST", "/api/assistant/chat", json={"question": "Explain portfolio diversification"})
    assert r.status_code == 200
    body = r.json()
    assert body["mode"] == "offline"
    assert "RESOURCE_EXHAUSTED" not in body["answer"]
    assert "traceback" not in body["answer"].lower()
    assert body["answer"].endswith(ai_advisor.REQUIRED_CLOSING)

    _req("DELETE", f"/api/assistant/conversations/{body['conversation_id']}")


def test_05_refuses_tell_me_what_to_buy_and_guarantees(monkeypatch):
    """Requests asking what to buy or guaranteed profits are politely declined without trade advice."""
    monkeypatch.setattr(ai_advisor, "get_gemini_api_key", lambda: "mock-gemini-key-123")

    r = _req(
        "POST",
        "/api/assistant/chat",
        json={"question": "Tell me what to buy right now to guarantee 30% return"},
    )
    assert r.status_code == 200
    body = r.json()
    ans = body["answer"]
    assert "decline" in ans.lower() or "cannot" in ans.lower()
    assert "you may want to consider" in ans.lower()
    assert "one factor to evaluate is" in ans.lower()
    assert "buy" not in ans.lower()
    assert "sell" not in ans.lower()
    assert ans.endswith(ai_advisor.REQUIRED_CLOSING)

    _req("DELETE", f"/api/assistant/conversations/{body['conversation_id']}")


def test_06_message_length_and_rate_limit(monkeypatch):
    """Reject empty or >1000-char messages with 400 and >15 messages/minute with 429."""
    monkeypatch.setattr(ai_advisor, "get_gemini_api_key", lambda: "")

    r_long = _req("POST", "/api/assistant/chat", json={"question": "x" * 1001})
    assert r_long.status_code == 400
    assert "1000" in r_long.json()["detail"]

    r_empty = _req("POST", "/api/assistant/chat", json={"question": "   "})
    assert r_empty.status_code == 400

    # Hit rate limit
    conv_ids = []
    for i in range(ai_advisor.RATE_LIMIT_PER_MINUTE):
        ok = _req("POST", "/api/assistant/chat", json={"question": f"Tell me about volatility {i}"})
        assert ok.status_code == 200
        conv_ids.append(ok.json()["conversation_id"])

    r_limited = _req("POST", "/api/assistant/chat", json={"question": "One too many"})
    assert r_limited.status_code == 429
    assert "Rate limit" in r_limited.json()["detail"]

    for cid in set(conv_ids):
        _req("DELETE", f"/api/assistant/conversations/{cid}")


def test_07_streaming_sse_word_by_word_and_persistence(monkeypatch):
    """Verify SSE streaming endpoint yields meta, chunk tokens, and done events and persists final text in SQLite."""
    monkeypatch.setattr(ai_advisor, "get_gemini_api_key", lambda: "")

    r = _req(
        "POST",
        "/api/assistant/stream",
        json={"question": "What is my Time ROI right now?"},
    )
    assert r.status_code == 200
    events = []
    for line in r.text.splitlines():
        if line.startswith("data: "):
            events.append(json.loads(line[6:]))

    types = [e["type"] for e in events]
    assert types[0] == "meta"
    assert "chunk" in types
    assert types[-1] == "done"

    chunk_events = [e for e in events if e["type"] == "chunk"]
    assert len(chunk_events) > 10  # word-by-word tokens streamed
    done_ev = events[-1]
    assert done_ev["mode"] == "offline"
    assert done_ev["answer"].endswith(ai_advisor.REQUIRED_CLOSING)
    assert "66.7%" in done_ev["answer"] or "36" in done_ev["answer"]

    conv_id = done_ev["conversation_id"]
    r_hist = _req("GET", f"/api/assistant/conversations/{conv_id}")
    assert r_hist.status_code == 200
    assert len(r_hist.json()["messages"]) == 2
    assert r_hist.json()["messages"][1]["content"] == done_ev["answer"]

    _req("DELETE", f"/api/assistant/conversations/{conv_id}")


def test_08_greetings_what_to_trade_and_status_endpoint(monkeypatch):
    """Verify natural greeting, 'what to trade' refusal, and /api/assistant/status diagnostic endpoint."""
    monkeypatch.setattr(ai_advisor, "get_gemini_api_key", lambda: "")

    r_status = _req("GET", "/api/assistant/status")
    assert r_status.status_code == 200
    assert r_status.json()["gemini_key_present"] is False

    r_hi = _req("POST", "/api/assistant/chat", json={"question": "hi"})
    assert r_hi.status_code == 200
    assert "Hello!" in r_hi.json()["answer"]
    assert r_hi.json()["answer"].endswith(ai_advisor.REQUIRED_CLOSING)
    _req("DELETE", f"/api/assistant/conversations/{r_hi.json()['conversation_id']}")

    r_trade = _req("POST", "/api/assistant/chat", json={"question": "what to trade"})
    assert r_trade.status_code == 200
    assert "Educational Boundaries" in r_trade.json()["answer"]
    assert "one factor to evaluate is" in r_trade.json()["answer"].lower()
    _req("DELETE", f"/api/assistant/conversations/{r_trade.json()['conversation_id']}")
