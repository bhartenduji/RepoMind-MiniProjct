"""Paginated PDF rendering for the technical report export."""

from html import escape
from io import BytesIO
import re

from reportlab.lib import colors
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle, getSampleStyleSheet
from reportlab.platypus import LongTable, Paragraph, SimpleDocTemplate, Spacer, TableStyle


def render_report_pdf(markdown: str) -> bytes:
    output = BytesIO()
    document = SimpleDocTemplate(
        output, pagesize=A4, title="RepoMind Technical Report", author="RepoMind",
        leftMargin=42, rightMargin=42, topMargin=48, bottomMargin=48,
    )
    styles = getSampleStyleSheet()
    styles["Title"].alignment = 0
    styles["Title"].keepWithNext = True
    styles["Heading2"].textColor = colors.HexColor("#075c5a")
    code_style = ParagraphStyle(
        "Code", parent=styles["Normal"], fontName="Courier", fontSize=8,
        leading=11, backColor=colors.HexColor("#eef5f5"),
    )
    cell_style = ParagraphStyle(
        "Cell", parent=styles["Normal"], fontSize=8, leading=10,
    )

    def rich_text(value: str) -> str:
        value = escape(value)
        value = re.sub(r"`([^`]+)`", r'<font name="Courier">\1</font>', value)
        return re.sub(r"\*\*([^*]+)\*\*", r"<b>\1</b>", value)

    def number_page(canvas, doc):
        canvas.setFont("Helvetica", 9)
        canvas.setFillColor(colors.HexColor("#475569"))
        canvas.drawString(doc.leftMargin, 27, "RepoMind  /  Repository Report")
        canvas.drawRightString(A4[0] - doc.rightMargin, 27, str(doc.page))

    story = []
    table_rows = []
    in_code = False
    headings = {1: "Title", 2: "Heading2", 3: "Heading3", 4: "Heading4"}
    for line in [*markdown.splitlines(), ""]:
        if not in_code and line.startswith("|") and line.endswith("|"):
            cells = [cell.strip() for cell in line[1:-1].split("|")]
            if not all(re.fullmatch(r":?-+:?", cell) for cell in cells):
                table_rows.append(cells)
            continue
        if table_rows:
            columns = max(map(len, table_rows))
            rows = [[Paragraph(rich_text(cell), cell_style) for cell in row]
                    for row in table_rows]
            story.append(LongTable(
                rows, colWidths=[(document.width - 12) / columns] * columns,
                repeatRows=1, splitInRow=1,
                style=TableStyle([
                    ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#d3e9e8")),
                    ("ROWBACKGROUNDS", (0, 1), (-1, -1),
                     [colors.white, colors.HexColor("#f4f7f9")]),
                    ("VALIGN", (0, 0), (-1, -1), "TOP"),
                ]),
            ))
            table_rows = []
        if line.startswith("```"):
            in_code = not in_code
        elif in_code:
            content = escape(line).replace(" ", "&nbsp;")
            story.append(Paragraph(content or "&nbsp;", code_style))
        elif line.startswith("#") and " " in line:
            marker, heading = line.split(" ", 1)
            story.append(Paragraph(rich_text(heading), styles[headings.get(len(marker), "Heading4")]))
        elif line and line != "---":
            story.append(Paragraph(rich_text(line), styles["BodyText"]))
        else:
            story.append(Spacer(1, 5))

    document.build(story, onFirstPage=number_page, onLaterPages=number_page)
    return output.getvalue()
