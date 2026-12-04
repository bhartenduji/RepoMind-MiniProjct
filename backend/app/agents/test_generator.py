import ast
import re
from pathlib import Path
from typing import Any
from app.agents.base import BaseAgent, AgentContext, AgentResult
from app.parsers.python_ast import PythonAstExtractor


class TestGeneratorAgent(BaseAgent):
    __test__ = False

    def __init__(self):
        super().__init__(
            name="test_generator",
            description="Generates candidate test files and assertions adhering to repository test conventions.",
        )

    async def execute(self, context: AgentContext) -> AgentResult:
        findings = []
        evidence = []
        generated_tests = []

        target_file = context.target_files[0] if context.target_files else "app/service.py"
        test_file_path = f"tests/test_{Path(target_file).stem}.py"

        code_snippet = context.code_snippet
        if not code_snippet and context.repo_path and context.target_files:
            file_p = Path(context.repo_path) / target_file
            if file_p.exists() and file_p.is_file():
                try:
                    code_snippet = file_p.read_text(encoding="utf-8", errors="ignore")
                except Exception:
                    pass

        functions_to_test = []
        syntax_error = None
        if code_snippet:
            extractor = PythonAstExtractor()
            symbols = extractor.extract_symbols(code_snippet)
            functions_to_test = [s for s in symbols if s.symbol_type in ("function", "method")]
            if target_file.endswith(".py"):
                try:
                    ast.parse(code_snippet)
                except SyntaxError as exc:
                    syntax_error = str(exc)

        if context.target_symbols:
            wanted = context.target_symbols[0]
            functions_to_test = [fn for fn in functions_to_test if fn.name == wanted or fn.qualified_name.endswith(wanted)]

        # Generate test code
        test_lines = ["import ast", "import pytest", "from pathlib import Path", "", f"# Generated checks for {target_file}.", ""]

        if context.repo_path:
            test_lines.extend([f"SOURCE = Path({target_file!r}).read_text(encoding='utf-8')", ""])
        else:
            test_lines.extend([f"SOURCE = {code_snippet or ''!r}", ""])

        if code_snippet and target_file.endswith(".py"):
            # A deterministic executable check is useful even when domain
            # fixtures and expected return values are not available.
            test_lines.extend([
                "def test_module_has_valid_python_syntax():",
                "    ast.parse(SOURCE)",
                "",
            ])
            findings.append({
                "symbol": "module syntax",
                "test_function": "test_module_has_valid_python_syntax",
                "target_file": target_file,
            })

        if functions_to_test:
            for fn in functions_to_test:
                safe_name = re.sub(r"\W+", "_", fn.qualified_name).strip("_")
                test_fn_name = f"test_{safe_name}_symbol_exists"
                test_lines.extend([
                    f"def {test_fn_name}():",
                    f'    """Verify the declared symbol {fn.name} exists."""',
                    f"    # TODO: Supply fixture inputs for {fn.signature or fn.name}",
                    "    tree = ast.parse(SOURCE)",
                    f"    assert any(isinstance(node, (ast.FunctionDef, ast.AsyncFunctionDef)) and node.name == {fn.name!r} for node in ast.walk(tree))",
                    "",
                    f"def test_{safe_name}_edge_cases():",
                    '    pytest.skip("Behavioral assertions require domain fixtures and expected results")',
                    "",
                ])
                findings.append({
                    "symbol": fn.name,
                    "test_function": test_fn_name,
                    "target_file": target_file,
                })
        else:
            if code_snippet:
                test_lines.extend([
                    "def test_source_was_provided():",
                    f"    assert bool({code_snippet!r}.strip())",
                    "",
                ])
            else:
                test_lines.extend([
                    "def test_target_file_exists():",
                    f"    assert Path({target_file!r}).is_file()",
                    "",
                ])
            findings.append({
                "symbol": "source availability",
                "test_function": "test_target_file_exists" if not code_snippet else "test_source_was_provided",
                "target_file": target_file,
            })

        from app.agents.behavioral_tests import build_behavior_tests
        try:
            behavior_lines, coverage = build_behavior_tests(code_snippet or "", target_file, context.target_symbols[0] if context.target_symbols else None, context.metadata.get("behavior_cases"), inline=not bool(context.repo_path))
        except (SyntaxError, ValueError) as exc:
            return AgentResult(agent_name=self.name, status="failed", errors=[str(exc)])
        test_lines.extend(behavior_lines)
        generated_code = "\n".join(test_lines)
        generated_tests.append({
            "test_path": test_file_path,
            "code": generated_code,
            "target_file": target_file,
        })

        evidence.append({
            "target_functions_found": len(functions_to_test),
            "generated_test_file": test_file_path,
        })

        return AgentResult(
            agent_name=self.name,
            status="success",
            findings=findings,
            evidence_references=evidence,
            data={
            "coverage": coverage,
            "generated_tests": generated_tests,
                "primary_test_path": test_file_path,
                "primary_test_code": generated_code,
            },
            next_recommended_action="verify_in_sandbox",
        )
