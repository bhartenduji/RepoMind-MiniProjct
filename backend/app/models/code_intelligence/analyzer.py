import ast
from textwrap import dedent
from dataclasses import dataclass, field
from typing import Optional, Any
from app.models.registry import ModelResult
from app.core.config import get_settings


@dataclass
class ComplexityMetrics:
    line_count: int = 0
    cyclomatic_complexity: int = 1
    branch_count: int = 0
    comment_lines: int = 0


@dataclass
class StaticAnalysisFacts:
    symbol_name: Optional[str] = None
    language: str = "python"
    signature: Optional[str] = None
    parameters: list[dict[str, str]] = field(default_factory=list)
    return_type: Optional[str] = None
    docstring: Optional[str] = None
    imports: list[str] = field(default_factory=list)
    symbol_references: list[str] = field(default_factory=list)
    complexity: ComplexityMetrics = field(default_factory=ComplexityMetrics)


@dataclass
class LLMInterpretation:
    summary: str = ""
    purpose: str = ""
    design_patterns: list[str] = field(default_factory=list)
    potential_issues: list[str] = field(default_factory=list)
    is_available: bool = False


class CodeAnalyzer:
    """Combines deterministic static code analysis with optional LLM interpretation."""

    def __init__(self, llm_provider: Optional[str] = None, llm_api_key: Optional[str] = None):
        settings = get_settings()
        self.llm_provider = llm_provider or settings.llm_provider
        self.llm_api_key = llm_api_key or settings.llm_api_key

    def analyze(self, code_snippet: str, language: str = "python") -> ModelResult:
        lang = language.lower()
        facts = self._analyze_static(code_snippet, lang)
        summary = self._summarize(facts)

        evidence = [
            {"type": "complexity", "value": facts.complexity.cyclomatic_complexity},
            {"type": "lines", "value": facts.complexity.line_count},
            {"type": "params_count", "value": len(facts.parameters)},
        ]

        return ModelResult(
            model_name="code_intelligence",
            model_version="0.2.0-static",
            status="success",
            evidence=evidence,
            result={
                "summary": summary,
                "static_analysis_facts": {
                    "symbol_name": facts.symbol_name,
                    "language": facts.language,
                    "signature": facts.signature,
                    "parameters": facts.parameters,
                    "return_type": facts.return_type,
                    "docstring": facts.docstring,
                    "imports": facts.imports,
                    "symbol_references": facts.symbol_references,
                    "complexity": {
                        "line_count": facts.complexity.line_count,
                        "cyclomatic_complexity": facts.complexity.cyclomatic_complexity,
                        "branch_count": facts.complexity.branch_count,
                    },
                },
                "llm_interpretation": {
                    "summary": "",
                    "purpose": "",
                    "design_patterns": [],
                    "potential_issues": [],
                    "is_available": False,
                },
            },
        )

    def _analyze_static(self, code: str, language: str) -> StaticAnalysisFacts:
        facts = StaticAnalysisFacts(language=language)
        lines = code.splitlines()
        facts.complexity.line_count = len(lines)

        if language == "python":
            try:
                tree = ast.parse(dedent(code))
                branches = 0

                for node in ast.walk(tree):
                    if isinstance(node, (ast.If, ast.While, ast.For, ast.AsyncFor, ast.ExceptHandler, ast.With, ast.Try)):
                        branches += 1
                    elif isinstance(node, ast.BoolOp):
                        branches += len(node.values) - 1

                    if isinstance(node, (ast.FunctionDef, ast.AsyncFunctionDef)):
                        if not facts.symbol_name:
                            facts.symbol_name = node.name
                            facts.docstring = ast.get_docstring(node)
                            prefix = "async def" if isinstance(node, ast.AsyncFunctionDef) else "def"
                            facts.signature = f"{prefix} {node.name}({ast.unparse(node.args)})"

                            params = []
                            args = node.args
                            for arg in [*args.posonlyargs, *args.args, args.vararg, *args.kwonlyargs, args.kwarg]:
                                if arg is None:
                                    continue
                                ann = ast.unparse(arg.annotation) if arg.annotation else "Any"
                                params.append({"name": arg.arg, "type": ann})
                            facts.parameters = params

                            if node.returns:
                                facts.return_type = ast.unparse(node.returns)
                                facts.signature += f" -> {facts.return_type}"

                    elif isinstance(node, ast.ClassDef):
                        if not facts.symbol_name:
                            facts.symbol_name = node.name
                            facts.docstring = ast.get_docstring(node)
                            facts.signature = f"class {node.name}"

                    elif isinstance(node, (ast.Import, ast.ImportFrom)):
                        facts.imports.append(ast.unparse(node))

                    elif isinstance(node, ast.Call):
                        if isinstance(node.func, ast.Name):
                            facts.symbol_references.append(node.func.id)
                        elif isinstance(node.func, ast.Attribute):
                            facts.symbol_references.append(node.func.attr)

                facts.complexity.branch_count = branches
                facts.complexity.cyclomatic_complexity = 1 + branches
                return facts
            except Exception:
                pass

        # Heuristic for other languages or non-parseable Python
        branches = 0
        branch_keywords = ["if ", "else if", "elif ", "for ", "while ", "catch ", "switch ", "case "]
        for line in lines:
            if any(kw in line for kw in branch_keywords):
                branches += 1

        facts.complexity.branch_count = branches
        facts.complexity.cyclomatic_complexity = 1 + branches
        return facts

    def _summarize(self, facts: StaticAnalysisFacts) -> str:
        parts = [f"`{facts.signature}`." if facts.signature else f"{facts.language.title()} snippet ({facts.complexity.line_count} lines)."]
        if facts.docstring:
            parts.append(facts.docstring.splitlines()[0])
        calls = list(dict.fromkeys(facts.symbol_references))
        if calls:
            parts.append("Calls " + ", ".join(f"`{name}`" for name in calls[:5]) + ".")
        if facts.complexity.branch_count:
            parts.append(f"Detected {facts.complexity.branch_count} control-flow decisions.")
        return " ".join(parts)
