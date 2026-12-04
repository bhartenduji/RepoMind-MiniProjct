import json
from types import SimpleNamespace
from unittest.mock import AsyncMock

import httpx
import pytest

from app.core.config import Settings
from app.api.v1 import analysis
from app.models import llm


@pytest.mark.parametrize("provider", ["openai", "gemini"])
async def test_provider_request_is_opt_in_and_filters_credentials(monkeypatch, provider):
    requests = []
    monkeypatch.setattr(llm, "get_settings", lambda: Settings(
        llm_provider=provider, llm_model_name="test-model", llm_api_key="llm-test-key",
    ))
    actual_client = httpx.AsyncClient

    def respond(request):
        requests.append(request)
        body = json.loads(request.content)
        assert "very-sensitive-password" not in str(body)
        assert "private-key-payload" not in str(body)
        if provider == "openai":
            assert request.url.host == "api.openai.com"
            assert request.headers["authorization"] == "Bearer llm-test-key"
            assert body["messages"][1]["role"] == "user"
            return httpx.Response(200, json={"choices": [{"message": {"content": "An explanation."}}]})
        assert request.url.host == "generativelanguage.googleapis.com"
        assert request.url.path.endswith("/test-model:generateContent")
        assert request.headers["x-goog-api-key"] == "llm-test-key"
        return httpx.Response(200, json={"candidates": [{"content": {"parts": [
            {"thought": True, "text": "Hidden reasoning"}, {"text": "An explanation."},
        ]}}]})

    monkeypatch.setattr(llm, "AsyncClient", lambda **kw: actual_client(
        transport=httpx.MockTransport(respond), **kw
    ))
    context = {"snippet": 'password = "very-sensitive-password"\n-----BEGIN PRIVATE KEY-----\nprivate-key-payload\n-----END PRIVATE KEY-----'}
    assert await llm.explain(False, "Explain the snippet.", context) is None
    assert not requests
    result = await llm.explain(True, "Explain the snippet.", context)
    assert result.status == "completed"
    assert result.text == "An explanation."
    assert len(requests) == 1


async def test_bug_and_risk_keep_local_results_after_provider_error(client, monkeypatch):
    monkeypatch.setattr(llm, "get_settings", lambda: Settings(
        llm_provider="openai", llm_model_name="test-model", llm_api_key="llm-test-key",
    ))
    calls = []
    actual_client = httpx.AsyncClient

    def provider_error(request):
        payload = json.loads(json.loads(request.content)["messages"][1]["content"])
        calls.append(payload)
        return httpx.Response(429)

    bug_request = {"code_snippet": "def total():\n    return 1 / 0", "use_llm": True}
    risk_request = {"diff_text": "--- a/math.py\n+++ b/math.py\n@@ -1 +1 @@\n-x = 1\n+x = 3"}
    baseline = (await client.post("/api/v1/intelligence/risk", json=risk_request)).json()

    monkeypatch.setattr(llm, "AsyncClient", lambda **kw: actual_client(
        transport=httpx.MockTransport(provider_error), **kw
    ))
    bug = (await client.post("/api/v1/intelligence/bug-analysis", json=bug_request)).json()
    assert any(finding["rule_id"] == "ZERO_DIVISOR" for finding in bug["candidates"])
    assert bug["llm_explanation"]["status"] == "unavailable"
    assert "source_excerpt" in calls[0]

    risk = (await client.post("/api/v1/intelligence/risk", json={**risk_request, "use_llm": True})).json()
    assert risk["llm_explanation"]["status"] == "unavailable"
    assert risk["score"] == baseline["score"]
    assert risk["signals"] == baseline["signals"]
    assert set(calls[1]) == {"category", "score", "signals", "weighted_score"}


async def test_workspace_sends_bounded_evidence_and_saves_cloud_result(client, tmp_path, monkeypatch):
    source = "def add(a, b):\n    return a + b"
    (tmp_path / "maths.py").write_text(source, encoding="utf-8")
    registered = await client.post("/api/v1/repositories", json={
        "name": "Math example", "source": "local", "path": str(tmp_path),
    })
    repository_id = registered.json()["id"]
    record = SimpleNamespace(file_path="maths.py", symbol="add", start_line=1, end_line=2, content=source,
                             relevance_score=1, retrieval_method="vector")
    retrieval = SimpleNamespace(evidence=[record] * 5, timing_ms=1, retrieval_mode="hybrid",
                                degraded=False, degradation_reason=None)
    knowledge = SimpleNamespace(
        get_vector_store=AsyncMock(return_value=SimpleNamespace(records={1: SimpleNamespace(repository_id=repository_id)})),
        get_retriever=AsyncMock(return_value=SimpleNamespace(retrieve=AsyncMock(return_value=retrieval))),
        get_embedding_service=AsyncMock(return_value=SimpleNamespace(get_model_name=lambda: "local-test")),
    )
    monkeypatch.setattr(analysis, "get_knowledge_service", lambda: knowledge)
    monkeypatch.setattr(llm, "get_settings", lambda: Settings(
        llm_provider="gemini", llm_model_name="test-model", llm_api_key="llm-test-key",
    ))

    def respond(request):
        payload = json.loads(json.loads(request.content)["contents"][0]["parts"][0]["text"])
        assert len(payload["evidence"]) == 3
        assert payload["evidence"][0]["content"] == source
        return httpx.Response(200, json={"candidates": [{"content": {"parts": [{"text": "It adds two values."}]}}]})

    monkeypatch.setattr(llm, "AsyncClient", lambda **kw: httpx.AsyncClient(
        transport=httpx.MockTransport(respond), **kw
    ))
    result = await client.post("/api/v1/analysis/ask", json={
        "repository_id": repository_id, "question": "Explain add", "use_llm": True,
    })
    assert result.status_code == 200
    data = result.json()
    assert "maths.py:1" in data["answer"]
    assert data["llm_explanation"]["text"] == "It adds two values."
    saved = await client.get(f"/api/v1/analysis/{data['id']}")
    assert saved.json()["llm_explanation"] == data["llm_explanation"]
