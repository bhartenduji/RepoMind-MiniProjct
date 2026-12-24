"""One-page, repository-scoped PDF export shared by the web and mobile clients."""

from html import escape
from io import BytesIO

from reportlab.lib import colors
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle
from reportlab.pdfgen.canvas import Canvas
from reportlab.platypus import Paragraph

from typing import TYPE_CHECKING

if TYPE_CHECKING:
    from app.reports.models import ComprehensiveRepositoryReport


def render_report_pdf(report: "ComprehensiveRepositoryReport") -> bytes:
    output = BytesIO()
    page = Canvas(output, pagesize=A4)
    page.setTitle("RepoMind Repository Brief")
    width, height = A4
    margin = 48
    available = width - 2 * margin
    y = height - margin
    summary = report.executive_summary

    def paragraph(value, size=11, bold=False, color="#202d36", limit=160):
        nonlocal y
        text = " ".join(str(value).split())
        if len(text) > limit:
            text = text[:limit - 3].rstrip() + "..."
        style = ParagraphStyle("brief", fontName="Helvetica-Bold" if bold else "Helvetica",
                               fontSize=size, leading=size + 4, textColor=colors.HexColor(color))
        block = Paragraph(escape(text), style)
        _, used = block.wrap(available, height)
        y -= used
        block.drawOn(page, margin, y)
        y -= 5

    def heading(title):
        nonlocal y
        y -= 12
        paragraph(title, 13, True, "#075c5a")

    paragraph("RepoMind  /  Repository brief", 11, True, "#075c5a")
    paragraph(report.repository_name, 22, True, limit=64)
    paragraph("Report generated: " + report.generated_at, 9)
    paragraph("Index status: " + report.index_status + "  |  Indexed commit: " + (report.indexed_commit or "unavailable"), 9)
    paragraph("Index completed: " + (report.indexed_at or "unavailable"), 9)
    paragraph("Metric definitions: " + report.metric_version + "  |  See workspace report for full definitions.", 8)
    paragraph(summary.project_purpose, limit=210)

    heading("Repository at a glance")
    paragraph(f"{summary.total_files:,} files    |    {summary.total_symbols:,} symbols    |    "
              f"{summary.total_lines:,} indexed lines    |    {report.inventory.test_files_count:,} test files")
    paragraph("Primary language: " + summary.primary_language, limit=85)
    paragraph("Architecture: " + summary.architecture_style, limit=110)
    paragraph("Structural heuristic: " + (f"{summary.overall_health_score}/100" if summary.overall_health_score is not None else "unavailable")
              + "  |  Not model accuracy or a security rating.", 8, limit=120)
    git = report.git_analytics
    paragraph(f"Git history: {git.total_commits:,} commits, {git.total_contributors:,} contributors"
              if git.is_git_repo else "Git history unavailable for this snapshot.")

    heading("Analysis highlights")
    paragraph(f"Detected {report.api_catalog.total_endpoints:,} API endpoints and "
              f"{report.database_er.tables_count:,} database tables.")
    deps = report.module_dependencies
    paragraph(f"Dependency analysis found {len(deps.circular_dependencies):,} cycles "
              f"and {len(deps.hotspots):,} hotspots.")
    paragraph(f"Indexing recorded {report.code_quality.parse_errors_count:,} parse errors.")
    paragraph(f"Reviewer feedback: {report.review_feedback.votes_total:,} structured votes; opinions, not measured accuracy.", 8, limit=120)

    heading("Recommended next steps")
    for item in summary.top_recommendations[:2] or ["No recommendations recorded."]:
        paragraph(item, limit=130)

    page.setFont("Helvetica", 9)
    page.setFillColor(colors.HexColor("#52646d"))
    page.drawString(margin, 32, "Full inventories and diagrams are available in the workspace report.")
    page.drawRightString(width - margin, 32, "1 / 1")
    page.showPage()
    page.save()
    return output.getvalue()
