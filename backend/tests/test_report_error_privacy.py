"""Unexpected report failures must not expose backend details to clients."""

import pytest

from app.reports.engine import ComprehensiveReportGenerator
from app.reports.models import ComprehensiveRepositoryReport


@pytest.mark.asyncio
@pytest.mark.parametrize("suffix", ["", "/markdown", "/html"])
async def test_report_failure_hides_internal_details(client, monkeypatch, suffix):
    monkeypatch.setenv("AUTH_REQUIRED", "false")

    async def fail_with_private_detail(self, repository_id):
        raise RuntimeError("private-server-path-and-secret-marker")

    monkeypatch.setattr(ComprehensiveReportGenerator, "generate", fail_with_private_detail)
    response = await client.get(f"/api/v1/repositories/fixture/report{suffix}")
    assert response.status_code == 500
    assert "private-server-path-and-secret-marker" not in response.text


def test_html_report_escapes_repository_title_and_sanitizes_markdown(monkeypatch):
    monkeypatch.setattr(ComprehensiveReportGenerator, "to_markdown", staticmethod(
        lambda report: "<img src=x onerror=alert(1)>"
    ))
    report = ComprehensiveRepositoryReport.model_construct(
        repository_name="</title><script>alert(1)</script>"
    )
    rendered = ComprehensiveReportGenerator.to_html(report)
    assert "</title><script>alert(1)</script>" not in rendered
    assert "&lt;/title&gt;&lt;script&gt;alert(1)&lt;/script&gt;" in rendered
    assert "DOMPurify.sanitize" in rendered
    assert "container.textContent = rawText" in rendered
