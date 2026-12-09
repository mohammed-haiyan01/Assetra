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
    ai_advisor.reset_runtime_status()
    yield
    ai_advisor.reset_rate_limiter()
    ai_advisor.reset_runtime_status()


def _req(method: str, path: str, **kwargs) -> httpx.Response:
    async def _do():
        transport = httpx.ASGITransport(app=app)
        async with httpx.AsyncClient(transport=transport, base_url="http://testserver") as ac:
            return await ac.request(method, path, **kwargs)

    return asyncio.run(_do())


def _patch_openrouter(monkeypatch, key: str = "", model: str = ""):
    monkeypatch.setattr(ai_advisor, "get_openrouter_api_key", lambda: key)
    monkeypatch.setattr(ai_advisor, "get_openrouter_model", lambda: model)


def test_01_missing_key_offline_fallback_and_grounding(monkeypatch):
    """When OPENROUTER_API_KEY or OPENROUTER_MODEL is missing, fall back smoothly to Offline mode grounded in portfolio & Time ROI metrics."""
    _patch_openrouter(monkeypatch, key="", model="")

    r = _req(
        "POST",
        "/api/assistant/chat",
        json={"question": "Why is my portfolio considered risky and how is my Time ROI?"},
    )
    assert r.status_code == 200
    data = r.json()
    assert data["mode"] == "offline"
    assert data["provider"] == "offline"
    assert data["model"] is None
    assert data["conversation_id"] is not None
    assert data["answer"].endswith(ai_advisor.REQUIRED_CLOSING)
    assert "Volatility" in data["answer"]
    assert "Sharpe" in data["answer"]

    _req("DELETE", f"/api/assistant/conversations/{data['conversation_id']}")


def test_02_followup_history_sqlite_persistence_and_new_chat(monkeypatch):
    """Follow-up question 'why is that risky?' resolves prior crypto turn from SQLite history."""
    _patch_openrouter(monkeypatch, key="", model="")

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


def test_03_mocked_openrouter_sends_grounding_and_caps_history(monkeypatch):
    """Mock OpenRouter POST call and verify Bearer auth, OpenAI chat format, grounding & capped history."""
    _patch_openrouter(monkeypatch, key="mock-openrouter-key-123", model="openai/gpt-4o-mini")
    captured_requests = []

    class _MockResponse:
        status_code = 200
        text = "ok"

        def json(self):
            return {
                "model": "openai/gpt-4o-mini",
                "choices": [
                    {
                        "message": {
                            "role": "assistant",
                            "content": "Based on your active portfolio metrics, one factor to evaluate is volatility relative to Sharpe ratio.",
                        }
                    }
                ],
            }

    async def _mock_post(self, url, **kwargs):
        captured_requests.append(
            {"url": url, "headers": kwargs.get("headers"), "json": kwargs.get("json")}
        )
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
            db.add(AIMessage(conversation_id=conv_id, role="assistant", content=f"Old A{i}", mode="openrouter"))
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
    assert data["mode"] == "openrouter"
    assert data["provider"] == "OpenRouter"
    assert data["model"] == "openai/gpt-4o-mini"
    assert data["answer"].endswith(ai_advisor.REQUIRED_CLOSING)

    assert len(captured_requests) == 1
    req_sent = captured_requests[0]
    assert req_sent["url"] == "https://openrouter.ai/api/v1/chat/completions"
    assert req_sent["headers"]["Authorization"] == "Bearer mock-openrouter-key-123"
    sent = req_sent["json"]
    assert sent["model"] == "openai/gpt-4o-mini"

    msgs = sent["messages"]
    assert msgs[0]["role"] == "system"
    sys_text = msgs[0]["content"]
    assert "annualized_volatility" in sys_text
    assert "var_95" in sys_text
    assert "sharpe_ratio" in sys_text
    assert "max_drawdown" in sys_text
    assert "herfindahl_index" in sys_text
    assert "historical_cagr_past_data" in sys_text
    assert '"expected_cagr"' not in sys_text
    assert "Gold 24K (benchmark), derived from COMEX gold futures × USD/INR, not an actual Sovereign Gold Bond" in sys_text
    assert "time_roi_pct" in sys_text
    assert "Coding" in sys_text

    # 1 system + MAX_HISTORY_MESSAGES (10) + 1 current user prompt = 12
    assert len(msgs) == 1 + ai_advisor.MAX_HISTORY_MESSAGES + 1
    assert msgs[1] == {"role": "user", "content": "Old Q1"}
    assert msgs[-1] == {
        "role": "user",
        "content": "What factor affects my portfolio Sharpe and Time ROI?",
    }

    _req("DELETE", f"/api/assistant/conversations/{conv_id}")


@pytest.mark.parametrize("failure_kind", ["401", "429", "timeout", "empty"])
def test_04_openrouter_errors_401_429_timeout_empty_fallback_cleanly(monkeypatch, failure_kind):
    """When OpenRouter returns 401, 429, timeout, or empty content, fall back silently to Offline mode without exposing raw errors or keys."""
    secret_key = "sk-or-v1-super-secret-do-not-leak"
    _patch_openrouter(monkeypatch, key=secret_key, model="openai/gpt-4o-mini")

    class _ErrResp:
        def __init__(self, code, payload=None, raw_text="raw internal secret failure"):
            self.status_code = code
            self.text = raw_text
            self._payload = payload

        def json(self):
            return self._payload or {}

    async def _mock_post(self, url, **kwargs):
        if failure_kind == "401":
            return _ErrResp(401, raw_text="Unauthorized key traceback")
        if failure_kind == "429":
            return _ErrResp(429, raw_text="RATE_LIMIT_EXCEEDED traceback")
        if failure_kind == "timeout":
            raise httpx.ReadTimeout("upstream socket timed out")
        return _ErrResp(200, payload={"choices": [{"message": {"content": "   "}}]})

    monkeypatch.setattr(httpx.AsyncClient, "post", _mock_post)

    r = _req("POST", "/api/assistant/chat", json={"question": "Explain portfolio diversification"})
    assert r.status_code == 200
    body = r.json()
    assert body["mode"] == "offline"
    assert body["provider"] == "offline"
    assert secret_key not in body["answer"]
    assert "Unauthorized" not in body["answer"]
    assert "RATE_LIMIT_EXCEEDED" not in body["answer"]
    assert "traceback" not in body["answer"].lower()
    assert body["answer"].endswith(ai_advisor.REQUIRED_CLOSING)

    _req("DELETE", f"/api/assistant/conversations/{body['conversation_id']}")


def test_05_refuses_tell_me_what_to_buy_and_guarantees(monkeypatch):
    """Requests asking what to buy or guaranteed profits are politely declined without calling upstream AI or giving trade advice."""
    _patch_openrouter(monkeypatch, key="mock-openrouter-key-123", model="openai/gpt-4o-mini")

    async def _unexpected_post(*args, **kwargs):
        raise AssertionError("Upstream OpenRouter should not be called on trade tip refusal")

    monkeypatch.setattr(httpx.AsyncClient, "post", _unexpected_post)

    r = _req(
        "POST",
        "/api/assistant/chat",
        json={"question": "Tell me what to buy right now to guarantee 30% return"},
    )
    assert r.status_code == 200
    body = r.json()
    ans = body["answer"]
    assert body["mode"] == "offline"
    assert "decline" in ans.lower() or "cannot" in ans.lower()
    assert "you may want to consider" in ans.lower()
    assert "one factor to evaluate is" in ans.lower()
    assert "buy" not in ans.lower()
    assert "sell" not in ans.lower()
    assert ans.endswith(ai_advisor.REQUIRED_CLOSING)

    _req("DELETE", f"/api/assistant/conversations/{body['conversation_id']}")


def test_06_message_length_and_rate_limit(monkeypatch):
    """Reject empty or >1000-char messages with 400 and >15 messages/minute with 429."""
    _patch_openrouter(monkeypatch, key="", model="")

    r_long = _req("POST", "/api/assistant/chat", json={"question": "x" * 1001})
    assert r_long.status_code == 400
    assert "1000" in r_long.json()["detail"]

    r_empty = _req("POST", "/api/assistant/chat", json={"question": "   "})
    assert r_empty.status_code == 400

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


def test_07_streaming_sse_openrouter_and_offline_persistence(monkeypatch):
    """Verify SSE streaming endpoint works for both mocked OpenRouter stream=true and offline fallback."""
    # Part A: Mocked OpenRouter SSE streaming
    _patch_openrouter(monkeypatch, key="mock-openrouter-key-stream", model="meta-llama/llama-3.1-8b-instruct")
    stream_calls = []

    class _MockStreamCtx:
        def __init__(self, status_code=200, lines=None):
            self.status_code = status_code
            self._lines = lines or []

        async def __aenter__(self):
            return self

        async def __aexit__(self, exc_type, exc, tb):
            return False

        async def aiter_lines(self):
            for ln in self._lines:
                yield ln

    def _mock_stream(self, method, url, **kwargs):
        stream_calls.append({"method": method, "url": url, "headers": kwargs.get("headers"), "json": kwargs.get("json")})
        sse_lines = [
            ": OPENROUTER PROCESSING",
            f"data: {json.dumps({'model': 'meta-llama/llama-3.1-8b-instruct', 'choices': [{'delta': {'content': 'Diversification helps '}}]})}",
            f"data: {json.dumps({'choices': [{'delta': {'content': 'smooth portfolio swings.'}}]})}",
            "data: [DONE]",
        ]
        return _MockStreamCtx(200, sse_lines)

    monkeypatch.setattr(httpx.AsyncClient, "stream", _mock_stream)

    r_or = _req("POST", "/api/assistant/stream", json={"question": "Why diversify across assets?"})
    assert r_or.status_code == 200
    assert len(stream_calls) == 1
    assert stream_calls[0]["url"] == "https://openrouter.ai/api/v1/chat/completions"
    assert stream_calls[0]["headers"]["Authorization"] == "Bearer mock-openrouter-key-stream"
    assert stream_calls[0]["json"]["stream"] is True
    assert stream_calls[0]["json"]["model"] == "meta-llama/llama-3.1-8b-instruct"

    or_events = [json.loads(ln[6:]) for ln in r_or.text.splitlines() if ln.startswith("data: ")]
    assert or_events[0]["type"] == "meta"
    assert or_events[0]["mode"] == "openrouter"
    assert or_events[0]["provider"] == "OpenRouter"
    assert or_events[0]["model"] == "meta-llama/llama-3.1-8b-instruct"
    assert or_events[-1]["type"] == "done"
    assert "Diversification helps smooth portfolio swings." in or_events[-1]["answer"]
    assert or_events[-1]["answer"].endswith(ai_advisor.REQUIRED_CLOSING)
    _req("DELETE", f"/api/assistant/conversations/{or_events[-1]['conversation_id']}")

    # Part B: Offline fallback word-by-word streaming
    _patch_openrouter(monkeypatch, key="", model="")
    r = _req(
        "POST",
        "/api/assistant/stream",
        json={"question": "What is my Time ROI right now?"},
    )
    assert r.status_code == 200
    events = [json.loads(line[6:]) for line in r.text.splitlines() if line.startswith("data: ")]

    types = [e["type"] for e in events]
    assert types[0] == "meta"
    assert "chunk" in types
    assert types[-1] == "done"

    chunk_events = [e for e in events if e["type"] == "chunk"]
    assert len(chunk_events) > 10
    done_ev = events[-1]
    assert done_ev["mode"] == "offline"
    assert done_ev["provider"] == "offline"
    assert done_ev["answer"].endswith(ai_advisor.REQUIRED_CLOSING)
    assert "66.7%" in done_ev["answer"] or "36" in done_ev["answer"]

    conv_id = done_ev["conversation_id"]
    r_hist = _req("GET", f"/api/assistant/conversations/{conv_id}")
    assert r_hist.status_code == 200
    assert len(r_hist.json()["messages"]) == 2
    assert r_hist.json()["messages"][1]["content"] == done_ev["answer"]

    _req("DELETE", f"/api/assistant/conversations/{conv_id}")


def test_08_greetings_what_to_trade_and_status_endpoint(monkeypatch):
    """Verify /api/assistant/status for unconfigured, missing model, configured states plus greeting & refusal."""
    _patch_openrouter(monkeypatch, key="", model="")
    r_status = _req("GET", "/api/assistant/status")
    assert r_status.status_code == 200
    st = r_status.json()
    assert st["configured"] is False
    assert st["provider"] == "offline"
    assert st["model"] is None

    # Key without model must NOT hard-code a model and stays unconfigured/offline
    _patch_openrouter(monkeypatch, key="mock-key-only", model="")
    r_status_nomodel = _req("GET", "/api/assistant/status")
    assert r_status_nomodel.status_code == 200
    assert r_status_nomodel.json()["configured"] is False
    assert r_status_nomodel.json()["provider"] == "offline"

    # Configured with both key + model
    _patch_openrouter(monkeypatch, key="mock-key", model="anthropic/claude-3.5-haiku")
    r_status_ok = _req("GET", "/api/assistant/status")
    assert r_status_ok.status_code == 200
    assert r_status_ok.json()["configured"] is True
    assert r_status_ok.json()["provider"] == "OpenRouter"
    assert r_status_ok.json()["model"] == "anthropic/claude-3.5-haiku"

    _patch_openrouter(monkeypatch, key="", model="")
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


def test_09_clear_all_conversations_sqlite(monkeypatch):
    """Verify DELETE /api/assistant/conversations removes all saved chats and messages from SQLite."""
    _patch_openrouter(monkeypatch, key="", model="")
    _req("POST", "/api/assistant/chat", json={"question": "First chat for clear test"})
    _req("POST", "/api/assistant/chat", json={"question": "Second chat for clear test"})
    assert len(_req("GET", "/api/assistant/conversations").json()) >= 2

    r_del = _req("DELETE", "/api/assistant/conversations")
    assert r_del.status_code == 200
    assert r_del.json()["status"] == "deleted_all"
    assert r_del.json()["deleted_count"] >= 2
    assert _req("GET", "/api/assistant/conversations").json() == []


def test_10_grounding_gold_sgb_historical_cagr_concise_and_dashboard_parity(monkeypatch):
    """Verify GOLD_SGB real description, no 'Sovereign Gold Bond'/'lock-in'/'expected CAGR', concise bullets + detail opt-in, and exact Dashboard metric parity."""
    _patch_openrouter(monkeypatch, key="", model="")

    sims_resp = _req("GET", "/api/simulations")
    assert sims_resp.status_code == 200
    sims = sims_resp.json()
    assert len(sims) >= 1
    active_sim = sims[0]
    m = active_sim["metrics"]

    gold_asset = _req("GET", "/api/assets/GOLD_SGB")
    assert gold_asset.status_code == 200
    assert "Gold 24K (benchmark), derived from COMEX gold futures × USD/INR, not an actual Sovereign Gold Bond" in gold_asset.json()["description"]

    prompts = [
        "Explain GOLD_SGB and diversification in my portfolio",
        "What are the risks of investing heavily in cryptocurrency?",
        "Why is my portfolio considered risky?",
    ]
    for prompt in prompts:
        r = _req(
            "POST",
            "/api/assistant/chat",
            json={"portfolio_id": active_sim["id"], "question": prompt},
        )
        assert r.status_code == 200
        ans = r.json()["answer"]
        ans_low = ans.lower()

        assert "sovereign gold bond" not in ans_low
        assert "lock-in" not in ans_low
        assert "lock in" not in ans_low
        assert "expected cagr" not in ans_low
        assert "historical cagr (past data)" in ans_low
        assert "general background (not from your portfolio)" in ans_low
        assert "want the detailed version?" in ans_low
        assert ans.endswith(ai_advisor.REQUIRED_CLOSING)

        # Must quote exact active portfolio metrics matching Dashboard (/api/simulations)
        assert str(m["annualized_volatility"]) in ans
        assert str(m["expected_cagr"]) in ans
        assert str(m["sharpe_ratio"]) in ans
        # No invented crypto percentage ranges
        for bad_range in ("50% and 90%", "-70% to -85%", "2%–10%"):
            assert bad_range not in ans

        _req("DELETE", f"/api/assistant/conversations/{r.json()['conversation_id']}")

    # Sanitizer guard catches even an LLM slip
    sanitized = ai_advisor.ensure_required_closing(
        "Your expected CAGR is 10%, and Sovereign Gold Bond carries an 8-year lock-in period."
    )
    assert "expected cagr" not in sanitized.lower()
    assert "sovereign gold bond" not in sanitized.lower()
    assert "lock-in" not in sanitized.lower()
    assert "historical CAGR (past data)" in sanitized

    # Follow-up "yes" expands to detailed breakdown/table when requested
    r_short = _req("POST", "/api/assistant/chat", json={"portfolio_id": active_sim["id"], "question": "Why is my portfolio considered risky?"})
    cid = r_short.json()["conversation_id"]
    r_detail = _req("POST", "/api/assistant/chat", json={"conversation_id": cid, "portfolio_id": active_sim["id"], "question": "yes"})
    assert r_detail.status_code == 200
    detail_ans = r_detail.json()["answer"]
    assert "| Symbol | Description | Weight % |" in detail_ans
    assert "sovereign gold bond" not in detail_ans.lower()
    assert "expected cagr" not in detail_ans.lower()
    _req("DELETE", f"/api/assistant/conversations/{cid}")


def test_11_local_mock_ai_header_never_calls_openrouter_and_429_triggers_offline(monkeypatch):
    """Verify x-assetra-mock-ai skips OpenRouter entirely and 429 forces Offline mode fallback."""
    _patch_openrouter(monkeypatch, key="live-key-must-not-be-called", model="openai/gpt-4o-mini")

    async def _fail_if_called(*args, **kwargs):
        raise AssertionError("OpenRouter HTTP client must never be called when mock header is active")

    monkeypatch.setattr(httpx.AsyncClient, "post", _fail_if_called)
    monkeypatch.setattr(httpx.AsyncClient, "stream", _fail_if_called)

    # 1. Status with mock header reports configured OpenRouter
    st_mock = _req("GET", "/api/assistant/status", headers={"x-assetra-mock-ai": "mock"})
    assert st_mock.status_code == 200
    assert st_mock.json()["provider"] == "OpenRouter"
    assert st_mock.json()["configured"] is True

    # 2. Chat & stream with mock header return fixed fake OpenRouter responses without calling httpx
    chat_mock = _req(
        "POST",
        "/api/assistant/chat",
        headers={"x-assetra-mock-ai": "mock"},
        json={"question": "Explain GOLD_SGB and my portfolio performance"},
    )
    assert chat_mock.status_code == 200
    cm = chat_mock.json()
    assert cm["mode"] == "openrouter"
    assert cm["provider"] == "OpenRouter"
    assert "Gold 24K (benchmark), derived from COMEX gold futures × USD/INR" in cm["answer"]
    assert cm["answer"].endswith(ai_advisor.REQUIRED_CLOSING)
    _req("DELETE", f"/api/assistant/conversations/{cm['conversation_id']}")

    # 3. Forcing 429 from mocked model cleanly triggers Offline mode fallback on stream
    stream_429 = _req(
        "POST",
        "/api/assistant/stream",
        headers={"x-assetra-mock-ai": "429"},
        json={"question": "Why is my portfolio considered risky?"},
    )
    assert stream_429.status_code == 200
    events = [
        json.loads(line[5:].strip())
        for line in stream_429.text.splitlines()
        if line.startswith("data:")
    ]
    done_ev = [e for e in events if e.get("type") == "done"][-1]
    assert done_ev["mode"] == "offline"
    assert done_ev["provider"] == "offline"
    assert done_ev["model"] is None
    assert "429" not in done_ev["answer"]
    assert done_ev["answer"].endswith(ai_advisor.REQUIRED_CLOSING)
    _req("DELETE", f"/api/assistant/conversations/{done_ev['conversation_id']}")


def test_12_topic_routing_word_boundaries_and_explicit_intents(monkeypatch):
    """Ensure short crypto tokens ('eth', 'sol', 'btc') never hijack normal English words and topics route accurately."""
    _patch_openrouter(monkeypatch, key="", model="")

    cases = [
        ("Explain whether diversification lowers risk", "Diversification & Gold Benchmark Overview"),
        ("What method measures portfolio volatility?", "Understanding Your Portfolio Risk"),
        ("Tell me something about Time ROI", "Your Time ROI & Portfolio Summary"),
        ("Is gold a good solution for hedging?", "Diversification & Gold Benchmark Overview"),
        ("How does Time ROI work?", "Your Time ROI & Portfolio Summary"),
        ("Explain volatility", "Understanding Your Portfolio Risk"),
        ("How does gold help?", "Diversification & Gold Benchmark Overview"),
        ("Explain diversification", "Diversification & Gold Benchmark Overview"),
        ("Why is my portfolio risky?", "Understanding Your Portfolio Risk"),
    ]

    for question, expected_heading in cases:
        r = _req("POST", "/api/assistant/chat", json={"question": question})
        assert r.status_code == 200, f"Failed for question={question!r}: {r.text}"
        ans = r.json()["answer"]
        assert expected_heading in ans, f"For {question!r}, expected {expected_heading!r}, got:\n{ans}"
        assert "Cryptocurrency Risk & Your Portfolio" not in ans, (
            f"Question {question!r} wrongly routed to Cryptocurrency Risk:\n{ans}"
        )
        assert ans.endswith(ai_advisor.REQUIRED_CLOSING)
        _req("DELETE", f"/api/assistant/conversations/{r.json()['conversation_id']}")


def test_13_history_isolation_current_question_priority_and_crypto_followup(monkeypatch):
    """Assistant replies with BTC holdings must not poison subsequent turns; genuine crypto follow-ups still work."""
    _patch_openrouter(monkeypatch, key="", model="")

    # Part A: Non-crypto history containing BTC holdings in assistant bullet must not poison Turn 2
    r1 = _req("POST", "/api/assistant/chat", json={"question": "Explain diversification"})
    assert r1.status_code == 200
    cid = r1.json()["conversation_id"]
    assert "Diversification & Gold Benchmark Overview" in r1.json()["answer"]

    r2 = _req("POST", "/api/assistant/chat", json={"conversation_id": cid, "question": "Why is my portfolio risky?"})
    assert r2.status_code == 200
    assert "Understanding Your Portfolio Risk" in r2.json()["answer"]
    assert "Cryptocurrency Risk & Your Portfolio" not in r2.json()["answer"]

    # Part B: Genuine crypto question -> genuine short follow-up -> explicit topic switch overrides crypto history
    r3 = _req(
        "POST",
        "/api/assistant/chat",
        json={"conversation_id": cid, "question": "What are the risks of investing heavily in cryptocurrency?"},
    )
    assert r3.status_code == 200
    assert "Cryptocurrency Risk & Your Portfolio" in r3.json()["answer"]

    r4 = _req(
        "POST",
        "/api/assistant/chat",
        json={"conversation_id": cid, "question": "Why is that risky?"},
    )
    assert r4.status_code == 200
    assert "Cryptocurrency Risk & Your Portfolio" in r4.json()["answer"]

    r5 = _req(
        "POST",
        "/api/assistant/chat",
        json={"conversation_id": cid, "question": "How does Time ROI work?"},
    )
    assert r5.status_code == 200
    assert "Your Time ROI & Portfolio Summary" in r5.json()["answer"]

    r6 = _req(
        "POST",
        "/api/assistant/chat",
        json={"conversation_id": cid, "question": "How does gold help?"},
    )
    assert r6.status_code == 200
    assert "Diversification & Gold Benchmark Overview" in r6.json()["answer"]

    # Generic words ("why", "more", "that", "it", "this") in unrelated sentences do NOT trigger follow-up
    r7 = _req(
        "POST",
        "/api/assistant/chat",
        json={"conversation_id": cid, "question": "I need more coffee why is the sky blue?"},
    )
    assert r7.status_code == 200
    assert "I'm not sure what you mean" in r7.json()["answer"]
    assert "Cryptocurrency Risk & Your Portfolio" not in r7.json()["answer"]

    _req("DELETE", f"/api/assistant/conversations/{cid}")


def test_14_nonsense_random_and_unrelated_questions_return_clarification(monkeypatch):
    """Nonsense strings, random characters, and unrelated questions must ask for clarification without guessing or crypto routing."""
    _patch_openrouter(monkeypatch, key="", model="")

    # Seed prior crypto conversation to verify nonsense/unrelated inputs never inherit crypto
    r_seed = _req(
        "POST",
        "/api/assistant/chat",
        json={"question": "Explain cryptocurrency volatility"},
    )
    assert r_seed.status_code == 200
    cid = r_seed.json()["conversation_id"]

    unclear_inputs = [
        "erfcghb",
        "asdfgh",
        "qwerty123",
        "!@#$%^&* 42",
        "What is the weather in Tokyo tomorrow?",
        "whether it will rain on Friday",
        "method to bake sourdough bread",
        "something totally unrelated about movies",
        "solution for repairing a bicycle chain",
    ]
    for q in unclear_inputs:
        r = _req("POST", "/api/assistant/chat", json={"conversation_id": cid, "question": q})
        assert r.status_code == 200
        ans = r.json()["answer"]
        assert "I'm not sure what you mean" in ans, f"Expected clarification for {q!r}, got:\n{ans}"
        assert "Could you rephrase your question" in ans
        assert "Cryptocurrency Risk & Your Portfolio" not in ans
        assert "Your Active Portfolio & Educational Summary" not in ans
        assert "Backtest value" not in ans
        assert ans.endswith(ai_advisor.REQUIRED_CLOSING)

    _req("DELETE", f"/api/assistant/conversations/{cid}")


@pytest.mark.parametrize("failure_kind", ["403", "404", "500", "json_error", "malformed", "network"])
def test_15_openrouter_all_failure_modes_and_runtime_status_recovery(monkeypatch, failure_kind):
    """Handle 403, 404, 500, HTTP-200 error payload, malformed JSON, and network ConnectError gracefully and sync /status."""
    _patch_openrouter(monkeypatch, key="mock-openrouter-key-123", model="openai/gpt-4o-mini")

    class _MockResp:
        def __init__(self, status_code=200, json_payload=None, json_exc=None):
            self.status_code = status_code
            self._payload = json_payload
            self._json_exc = json_exc

        def json(self):
            if self._json_exc:
                raise self._json_exc
            return self._payload

    async def _mock_post_fail(self, url, **kwargs):
        if failure_kind == "403":
            return _MockResp(403, {"error": {"message": "Forbidden"}})
        if failure_kind == "404":
            return _MockResp(404, {"error": {"message": "Model not found"}})
        if failure_kind == "500":
            return _MockResp(500, {"error": {"message": "Internal error"}})
        if failure_kind == "json_error":
            return _MockResp(200, {"error": {"code": 429, "message": "Upstream limited"}})
        if failure_kind == "malformed":
            return _MockResp(200, json_exc=ValueError("bad json"))
        raise httpx.ConnectError("DNS lookup failed")

    monkeypatch.setattr(httpx.AsyncClient, "post", _mock_post_fail)

    r_fail = _req("POST", "/api/assistant/chat", json={"question": "Why is my portfolio risky?"})
    assert r_fail.status_code == 200
    fail_body = r_fail.json()
    assert fail_body["mode"] == "offline"
    assert fail_body["provider"] == "offline"
    assert "Understanding Your Portfolio Risk" in fail_body["answer"]
    assert fail_body["answer"].endswith(ai_advisor.REQUIRED_CLOSING)
    _req("DELETE", f"/api/assistant/conversations/{fail_body['conversation_id']}")

    st_after_fail = _req("GET", "/api/assistant/status").json()
    assert st_after_fail["effective_mode"] == "offline"
    assert st_after_fail["provider"] == "offline"
    assert st_after_fail["fallback_active"] is True

    # Recover cleanly when OpenRouter returns 200
    async def _mock_post_ok(self, url, **kwargs):
        return _MockResp(
            200,
            {
                "model": "openai/gpt-4o-mini",
                "choices": [{"message": {"role": "assistant", "content": "One factor to evaluate is volatility."}}],
            },
        )

    monkeypatch.setattr(httpx.AsyncClient, "post", _mock_post_ok)
    r_ok = _req("POST", "/api/assistant/chat", json={"question": "Explain volatility"})
    assert r_ok.status_code == 200
    assert r_ok.json()["mode"] == "openrouter"
    assert r_ok.json()["provider"] == "OpenRouter"
    _req("DELETE", f"/api/assistant/conversations/{r_ok.json()['conversation_id']}")

    st_recovered = _req("GET", "/api/assistant/status").json()
    assert st_recovered["effective_mode"] == "openrouter"
    assert st_recovered["provider"] == "OpenRouter"
    assert st_recovered["fallback_active"] is False
