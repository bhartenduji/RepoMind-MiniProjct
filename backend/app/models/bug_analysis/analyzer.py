import ast
from dataclasses import dataclass, field
from typing import Optional, Any
from app.models.registry import ModelResult
from app.models.import_resolution_checks import scan_import_resolution


@dataclass
class BugCandidate:
    location: str
    description: str
    severity: str  # "high", "medium", "low"
    confidence: float
    evidence: list[str] = field(default_factory=list)
    is_hypothesis: bool = True  # Every candidate is marked as hypothesis or confirmed
    rule_id: str = ""


class BugAnalyzer:
    """Analyzes code, error traces, and tests to detect potential bugs and root causes."""

    def analyze(
        self,
        code_snippet: str,
        function_context: Optional[str] = None,
        error_message: Optional[str] = None,
        test_failures: Optional[list[str]] = None,
    ) -> ModelResult:
        candidates: list[BugCandidate] = []
        verification_steps: list[str] = []

        # 1. Static AST Bug Checks (for Python)
        try:
            tree = ast.parse(code_snippet)
            scope = tree
            if function_context:
                functions = {}
                for node in ast.walk(tree):
                    if isinstance(node, (ast.FunctionDef, ast.AsyncFunctionDef)):
                        functions.setdefault(node.name, []).append(node)
                queue = [function_context.split(".")[-1]]
                reached = set()
                selected = []
                while queue:
                    name = queue.pop(0)
                    if name in reached or len(reached) >= 50: continue
                    reached.add(name)
                    matches = functions.get(name, [])
                    if len(matches) != 1: continue
                    node = matches[0]; selected.append(node)
                    queue.extend(call.func.id for call in ast.walk(node) if isinstance(call, ast.Call) and isinstance(call.func, ast.Name))
                if selected:
                    scope = ast.Module(body=selected, type_ignores=[])
                    verification_steps.append("Investigated selected function and uniquely resolved same-file callees: " + ", ".join(sorted(reached)))
                else:
                    verification_steps.append("Selected function could not be resolved uniquely; analyzed the supplied module.")
            candidates.extend(self._check_ast_bugs(scope, code_snippet))
            for finding in scan_import_resolution(code_snippet, tree=scope):
                candidates.append(BugCandidate(
                    location=f"line {finding['line_number']}",
                    description=str(finding["description"]),
                    severity=str(finding["severity"]),
                    confidence=0.83,
                    evidence=[str(finding["suggestion"])],
                    is_hypothesis=True,
                    rule_id="IMPORT_SUBMODULE_SHADOWED",
                ))
        except SyntaxError as e:
            candidates.append(
                BugCandidate(
                    location=f"line {e.lineno}",
                    description=f"Syntax Error: {e.msg}",
                    severity="high",
                    confidence=1.0,
                    evidence=[str(e)],
                    is_hypothesis=False,  # Confirmed bug
                    rule_id="SYNTAX_ERROR",
                )
            )

        # 2. Error Message Correlation
        if error_message:
            corr_candidates, steps = self._correlate_error(code_snippet, error_message)
            candidates.extend(corr_candidates)
            verification_steps.extend(steps)

        # 3. Test Failure Correlation
        if test_failures:
            for tf in test_failures:
                verification_steps.append(f"Reproduce failure with test: {tf}")
                if "AssertionError" in tf and ("FAILED" in tf or "failed" in tf):
                    import re
                    test_name = re.search(r"(?m)(?:FAILED\s+)?[^\n]*::(test_[\w]+)", tf)
                    candidates.append(BugCandidate(
                        location=f"behavioral test {test_name.group(1)}" if test_name else "behavioral test",
                        description="A behavioral assertion failed during test execution; the observed result differs from the expected contract.",
                        severity="high",
                        confidence=1.0,
                        evidence=[line.strip() for line in tf.splitlines() if "AssertionError" in line or "FAILED" in line][:3],
                        is_hypothesis=False,
                        rule_id="BEHAVIORAL_REGRESSION",
                    ))

        default_steps = [
            "Run relevant unit tests against the module.",
            "Inspect variable values at identified locations using a debugger or log statements.",
            "Verify edge cases with None/null and empty collections.",
        ]
        verification_steps.extend([s for s in default_steps if s not in verification_steps])

        candidates = list({(c.location, c.rule_id, c.description): c for c in candidates}.values())
        return ModelResult(
            model_name="bug_analysis",
            model_version="0.1.0-heuristic",
            status="success",
            confidence=0.85 if candidates else 1.0,
            evidence=[{"candidate_count": len(candidates), "has_error_message": bool(error_message)}],
            result={
                "candidates": [
                    {
                        "location": c.location,
                        "description": c.description,
                        "severity": c.severity,
                        "confidence": c.confidence,
                        "evidence": c.evidence,
                        "is_hypothesis": c.is_hypothesis,
                        "rule_id": c.rule_id,
                    }
                    for c in candidates
                ],
                "recommended_verification": verification_steps,
            },
        )

    def _check_ast_bugs(self, tree: ast.AST, code: str) -> list[BugCandidate]:
        candidates: list[BugCandidate] = []

        managed_calls = {id(item.context_expr) for node in ast.walk(tree) if isinstance(node, (ast.With, ast.AsyncWith)) for item in node.items}

        class BugVisitor(ast.NodeVisitor):
            def visit_Try(self, node: ast.Try):
                for handler in node.handlers:
                    # Bare except
                    if handler.type is None:
                        candidates.append(
                            BugCandidate(
                                location=f"line {handler.lineno}",
                                description="Bare 'except:' catches all exceptions including SystemExit and KeyboardInterrupt.",
                                severity="medium",
                                confidence=0.9,
                                evidence=["Bare except clause detected without specifying Exception type."],
                                is_hypothesis=False,
                                rule_id="BARE_EXCEPT",
                            )
                        )
                    # Pass in except block
                    if len(handler.body) == 1 and isinstance(handler.body[0], ast.Pass):
                        candidates.append(
                            BugCandidate(
                                location=f"line {handler.lineno}",
                                description="Silent exception swallowing with 'pass'.",
                                severity="medium",
                                confidence=0.85,
                                evidence=["Exception handler body contains only 'pass'."],
                                is_hypothesis=False,
                                rule_id="SILENT_EXCEPTION",
                            )
                        )
                self.generic_visit(node)

            def visit_Call(self, node: ast.Call):
                # Check for open() without with statement
                if isinstance(node.func, ast.Name) and node.func.id == "open" and id(node) not in managed_calls:
                    # Check parent hierarchy (simple check)
                    candidates.append(
                        BugCandidate(
                            location=f"line {node.lineno}",
                            description="File opened with 'open()'. Verify it is managed within a 'with' context manager to prevent resource leaks.",
                            severity="low",
                            confidence=0.75,
                            evidence=["Direct call to open() without immediate with statement check."],
                            is_hypothesis=True,
                            rule_id="POTENTIAL_RESOURCE_LEAK",
                        )
                    )
                self.generic_visit(node)

            def visit_FunctionDef(self, node: ast.FunctionDef):
                self._check_dead_code(node.body)
                self.generic_visit(node)

            def visit_AsyncFunctionDef(self, node: ast.AsyncFunctionDef):
                self._check_dead_code(node.body)
                self.generic_visit(node)

            def _check_dead_code(self, body: list[ast.stmt]):
                found_terminator = False
                for stmt in body:
                    if found_terminator:
                        candidates.append(
                            BugCandidate(
                                location=f"line {stmt.lineno}",
                                description=f"Unreachable code after terminal statement.",
                                severity="medium",
                                confidence=0.95,
                                evidence=[f"Statement appears after return/raise/break."],
                                is_hypothesis=False,
                                rule_id="DEAD_CODE",
                            )
                        )
                    if isinstance(stmt, (ast.Return, ast.Raise, ast.Break, ast.Continue)):
                        found_terminator = True

        for node in ast.walk(tree):
            if isinstance(node, (ast.FunctionDef, ast.AsyncFunctionDef)):
                defaults = list(node.args.defaults) + [value for value in node.args.kw_defaults if value is not None]
                for value in defaults:
                    if isinstance(value, (ast.List, ast.Dict, ast.Set)):
                        candidates.append(BugCandidate(
                            location=f"line {value.lineno}",
                            description=f"Mutable default argument in {node.name} is shared across calls; use None and initialize inside the function.",
                            severity="medium", confidence=0.95,
                            evidence=[ast.get_source_segment(code, value) or "mutable literal"],
                            is_hypothesis=True, rule_id="MUTABLE_DEFAULT",
                        ))
            if isinstance(node, ast.BinOp) and isinstance(node.op, (ast.Div, ast.FloorDiv, ast.Mod)):
                if isinstance(node.right, ast.Constant) and isinstance(node.right.value, (int, float, complex)) and node.right.value == 0:
                    candidates.append(BugCandidate(
                        location=f"line {node.lineno}",
                        description="This expression divides or takes a remainder by literal zero if executed.",
                        severity="high", confidence=1.0,
                        evidence=[ast.get_source_segment(code, node) or "zero divisor"],
                        is_hypothesis=True, rule_id="ZERO_DIVISOR",
                    ))

        visitor = BugVisitor()
        visitor.visit(tree)
        return candidates

    def _correlate_error(self, code: str, error_message: str) -> tuple[list[BugCandidate], list[str]]:
        candidates = []
        steps = []

        if "NoneType" in error_message or "has no attribute" in error_message:
            candidates.append(
                BugCandidate(
                    location="runtime trace",
                    description=f"Attribute access on None/null: {error_message}",
                    severity="high",
                    confidence=0.88,
                    evidence=[error_message],
                    is_hypothesis=True,
                    rule_id="NONE_DEREFERENCE",
                )
            )
            steps.append("Add null-safety / None guard prior to the dereferenced attribute access.")

        elif "KeyError" in error_message:
            candidates.append(
                BugCandidate(
                    location="dictionary lookup",
                    description=f"Missing dictionary key: {error_message}",
                    severity="medium",
                    confidence=0.85,
                    evidence=[error_message],
                    is_hypothesis=True,
                    rule_id="MISSING_KEY",
                )
            )
            steps.append("Use dict.get(key, default) or verify dictionary key existence.")

        elif "IndexError" in error_message:
            candidates.append(
                BugCandidate(
                    location="sequence index",
                    description=f"Index out of bounds: {error_message}",
                    severity="high",
                    confidence=0.85,
                    evidence=[error_message],
                    is_hypothesis=True,
                    rule_id="INDEX_OUT_OF_BOUNDS",
                )
            )
            steps.append("Verify sequence length bounds before indexing.")

        # Correlate runtime evidence with exact source expressions where possible.
        import re
        match = re.search(r"KeyError:\s*['\"]([^'\"]+)['\"]", error_message)
        if match:
            try:
                for node in ast.walk(ast.parse(code)):
                    if isinstance(node, ast.Subscript) and isinstance(node.slice, ast.Constant) and node.slice.value == match.group(1):
                        for candidate in candidates:
                            if candidate.rule_id == "MISSING_KEY":
                                candidate.location = f"line {node.lineno}"
                                candidate.evidence.append(ast.get_source_segment(code, node) or "dictionary lookup")
            except SyntaxError:
                pass
        error_rules = {
            "ZeroDivisionError": ("ZERO_DIVISION_TRACE", "Check the denominator before division and reproduce with zero input."),
            "JSONDecodeError": ("INVALID_JSON_TRACE", "Validate JSON input and handle malformed or empty payloads explicitly."),
            "UnboundLocalError": ("UNBOUND_LOCAL_TRACE", "Initialize the variable on every branch before use."),
            "TypeError": ("TYPE_MISMATCH_TRACE", "Compare runtime argument types with the called function's input contract."),
        }
        for exception, (rule, step) in error_rules.items():
            if exception in error_message:
                candidates.append(BugCandidate(location="runtime trace", description=step, severity="high", confidence=0.85, evidence=[error_message], is_hypothesis=True, rule_id=rule))
                steps.append(step)
        return candidates, steps
