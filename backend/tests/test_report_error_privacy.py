"""Unexpected report failures must not expose backend details to clients."""

import pytest

from app.reports.engine import ComprehensiveReportGenerator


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
