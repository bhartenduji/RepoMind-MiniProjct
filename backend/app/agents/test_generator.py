import ast
import re
from pathlib import Path
from app.agents.base import BaseAgent, AgentContext, AgentResult
from app.ingestion.workspace import read_source_file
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

        candidates = context.target_files[:1] if context.code_snippet is not None else context.target_files
        target_file = next((file for file in candidates if Path(file).suffix.lower() == '.py'), None)
        if target_file is None and not candidates and context.code_snippet is not None:
            target_file = 'snippet.py'
        if target_file is None:
            target = f" Matched {candidates[0]}." if candidates else ""
            return AgentResult(agent_name=self.name, status='skipped',
                               warnings=[f"No Python source matched this request.{target} Select a .py file to generate pytest tests."],
                               data={'generated_tests': []})
        test_file_path = f"tests/test_{Path(target_file).stem}.py"

        code_snippet = context.code_snippet
        if code_snippet is None and context.repo_path:
            try:
                code_snippet = read_source_file(Path(context.repo_path).resolve(), target_file)
            except (OSError, ValueError) as exc:
                return AgentResult(agent_name=self.name, status='failed', errors=[f"Could not read {target_file}: {exc}"])
        if code_snippet is None:
            return AgentResult(agent_name=self.name, status='skipped', warnings=[f"Source unavailable for {target_file}."], data={'generated_tests': []})

        functions_to_test = []
        if code_snippet:
            extractor = PythonAstExtractor()
            symbols = extractor.extract_symbols(code_snippet)
            functions_to_test = [s for s in symbols if s.symbol_type in ("function", "method")]

        if context.target_symbols:
            wanted = context.target_symbols[0]
            functions_to_test = [fn for fn in functions_to_test if fn.name == wanted or fn.qualified_name.endswith(wanted)]

        # Generate test code
        test_lines = ["import ast", "import pytest", "from pathlib import Path", "", f"# Generated checks for {target_file!r}.", ""]

        if context.repo_path:
            test_lines.extend([f"SOURCE = Path({target_file!r}).read_text(encoding='utf-8')", ""])
        else:
            test_lines.extend([f"SOURCE = {code_snippet or ''!r}", ""])

        if code_snippet:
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

        contract_support = []
        contracts = {}
        if context.repo_path and functions_to_test and not Path(target_file).is_absolute() and ".." not in Path(target_file).parts:
            root = Path(context.repo_path).resolve()
            relative = Path("tests/repomind_contracts") / target_file
            if (root / relative).is_file():
                # Read contracts as text on the server. Only the sandbox imports them.
                contract_source = read_source_file(root, relative.as_posix())
                source_lines = contract_source.splitlines()
                for node in ast.parse(contract_source).body:
                    first = min([node.lineno] + [d.lineno for d in getattr(node, "decorator_list", [])])
                    block = "\n".join(source_lines[first - 1:node.end_lineno])
                    name = getattr(node, "name", "")
                    if name.startswith("test_"):
                        contracts[name] = block
                    else:
                        contract_support.append(block)
        matched_contracts = 0
        if functions_to_test:
            if contracts:
                test_lines.extend(contract_support)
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
                ])
                edge = f"test_{safe_name}_edge_cases"
                if edge in contracts:
                    test_lines.extend([contracts[edge], ""])
                    matched_contracts += 1
                else:
                    test_lines.extend([f"def {edge}():",
                                       '    pytest.skip("Behavioral assertions require domain fixtures and expected results")', ""])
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
        except SyntaxError as exc:
            return AgentResult(agent_name=self.name, status='failed',
                               errors=[f"{target_file}, line {exc.lineno}: {exc.msg}"])
        except ValueError as exc:
            return AgentResult(agent_name=self.name, status="failed", errors=[str(exc)])
        test_lines.extend(behavior_lines)
        if matched_contracts:
            coverage["repository_contracts"] = matched_contracts
            coverage["behavioral_cases"] += matched_contracts
            coverage["contract_file"] = relative.as_posix()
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
