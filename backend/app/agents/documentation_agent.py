from pathlib import Path
from typing import Any
from app.agents.base import BaseAgent, AgentContext, AgentResult
from app.models.code_intelligence.analyzer import CodeAnalyzer
from app.parsers.python_ast import PythonAstExtractor


class DocumentationAgent(BaseAgent):
    def __init__(self, code_analyzer: CodeAnalyzer | None = None):
        super().__init__(
            name="documentation_agent",
            description="Generates and updates documentation and docstrings from verified public interfaces.",
        )
        self.code_analyzer = code_analyzer or CodeAnalyzer()

    async def execute(self, context: AgentContext) -> AgentResult:
        findings = []
        evidence = []
        docs_generated = []

        code = context.code_snippet
        if not code and context.repo_path and context.target_files:
            file_p = Path(context.repo_path) / context.target_files[0]
            if file_p.exists() and file_p.is_file():
                try:
                    code = file_p.read_text(encoding="utf-8", errors="ignore")
                except Exception:
                    pass

        if code:
            extractor = PythonAstExtractor()
            symbols = extractor.extract_symbols(code)
            public_symbols = [s for s in symbols if not s.name.startswith("_")]

            doc_lines = [
                f"# Module Documentation",
                "",
                f"Generated documentation based on verified static analysis facts.",
                "",
                "## Public Interfaces",
                "",
            ]

            for s in public_symbols:
                doc_lines.extend([
                    f"### `{s.name}` ({s.symbol_type})",
                    f"- **Signature**: `{s.signature or s.name}`",
                    f"- **Docstring**: {s.docstring or 'No docstring provided.'}",
                    f"- **Defined at line**: {s.start_line}",
                    "",
                ])
                if not s.docstring:
                    findings.append({
                        "symbol": s.name,
                        "type": s.symbol_type,
                        "issue": "Missing docstring",
                        "line": s.start_line,
                    })

            generated_md = "\n".join(doc_lines)
            docs_generated.append({
                "target": context.target_files[0] if context.target_files else "module",
                "markdown": generated_md,
            })
            evidence.append({"public_symbols_analyzed": len(public_symbols)})
        else:
            generated_md = "# Project Documentation\nNo source code provided for analysis."
            docs_generated.append({"target": "general", "markdown": generated_md})

        return AgentResult(
            agent_name=self.name,
            status="success",
            findings=findings,
            evidence_references=evidence,
            data={
                "documents": docs_generated,
                "summary": "Documentation generated for public interface symbols.",
            },
            next_recommended_action="complete_workflow",
        )
