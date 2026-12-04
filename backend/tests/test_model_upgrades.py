import asyncio
import ast
import pytest
from app.agents.behavioral_tests import build_behavior_tests
from app.agents.test_generator import TestGeneratorAgent
from app.agents.base import AgentContext
from app.models.security_checks import scan_security
from app.models.bug_analysis.analyzer import BugAnalyzer
from app.models.import_resolution_checks import scan_import_resolution
from app.agents.code_reviewer import CodeReviewerAgent
from app.agents.base import AgentContext
from app.models.engineering_risk.analyzer import RiskAnalyzer
from app.knowledge.graph.import_resolution import resolve_python_imports

def test_contract_generation_calls_real_functions():
    lines, meta = build_behavior_tests("def add(a,b): return a+b", "maths.py", supplied=[{"function":"add","args":[2,3],"expected":5}])
    code = "\n".join(lines)
    ast.parse(code)
    assert "assert invoke() == 5" in code
    assert meta["oracle_sources"] == ["user_contract"]

def test_unknown_behavior_does_not_invent_expected_values():
    lines, meta = build_behavior_tests("def calculate(value): return external_service(value)", "service.py")
    assert meta["behavioral_cases"] == 0
    assert not lines

def test_docstring_examples_generate_executable_contracts():
    source = 'def add(a,b):\n    """>>> add(2, 3)\n    5\n    """\n    return a+b'
    lines, meta = build_behavior_tests(source,"maths.py")
    assert meta["doctest_contracts"] == 1
    assert "result.failed == 0" in "\n".join(lines)

@pytest.mark.parametrize("case", [{"function":"f","args":[]}, {"function":"f","expected":1,"raises":"ValueError"}, {"function":"f","raises":"os.system"}])
def test_invalid_contracts_rejected(case):
    with pytest.raises(ValueError): build_behavior_tests("def f(): pass", "f.py", supplied=[case])

def test_multiline_alias_security_check():
    code = 'from subprocess import run as launch\nlaunch(\n    command,\n    shell=True\n)'
    findings = scan_security(code)
    assert findings[0]["title"] == "Shell execution enabled"
    assert findings[0]["line_number"] == 2

def test_security_does_not_flag_comments_or_safe_calls():
    assert not scan_security('# eval(x)\nsubprocess.run(["echo", "ok"], shell=False)')

def test_same_file_callee_bug_is_included():
    code = 'def outer():\n    return inner()\ndef inner():\n    return 5/0\ndef unrelated(values=[]):\n    return values'
    result = BugAnalyzer().analyze(code,function_context="outer")
    rules = {c["rule_id"] for c in result.result["candidates"]}
    assert "ZERO_DIVISOR" in rules
    assert "MUTABLE_DEFAULT" not in rules

def test_keyerror_is_correlated_to_source_line():
    result = BugAnalyzer().analyze('def f(data):\n    return data["auth"]',error_message="KeyError: 'auth'")
    candidate = next(c for c in result.result["candidates"] if c["rule_id"] == "MISSING_KEY")
    assert candidate["location"] == "line 2"
    assert candidate["is_hypothesis"]

def test_security_risk_floor():
    result = RiskAnalyzer().analyze('--- a/auth.py\n+++ b/auth.py\n@@ -0,0 +1 @@\n+jwt.decode(token, options={"verify_signature": False})')
    assert result.result["category"] == "CRITICAL"
    assert result.confidence is None

def test_relative_and_package_imports():
    files = {"pkg/__init__.py":"", "pkg/service.py":"from . import core", "pkg/core.py":"", "other/core.py":"", "entry.py":"import pkg.service"}
    edges = resolve_python_imports(files)
    assert ("pkg/service.py", "pkg/core.py") in edges
    assert ("entry.py", "pkg/service.py") in edges
    assert ("pkg/service.py", "other/core.py") not in edges


def test_import_resolution_detects_submodule_shadowing():
    source = '''
def resolve_import(import_record, module_map):
    module_name = import_record.get("module")
    imported_name = import_record.get("name")
    if import_record.get("type") == "from":
        if module_name in module_map:
            return module_map[module_name]
        combined_module = f"{module_name}.{imported_name}"
        if combined_module in module_map:
            return module_map[combined_module]
'''
    findings = scan_import_resolution(source)
    assert len(findings) == 1
    assert findings[0]["line_number"] == 6


def test_import_resolution_does_not_flag_separate_import_branch():
    source = '''
def resolve_import(import_record, module_map):
    module_name = import_record.get("module")
    imported_name = import_record.get("name")
    if import_record.get("type") == "import":
        if module_name in module_map:
            return module_map[module_name]
    if import_record.get("type") == "from":
        combined_module = f"{module_name}.{imported_name}"
        if combined_module in module_map:
            return module_map[combined_module]
        if module_name in module_map:
            return module_map[module_name]
'''
    assert scan_import_resolution(source) == []


def test_bug_analysis_flags_import_submodule_shadowing_and_failure():
    source = '''
def resolve_import(import_record, module_map):
    import_type = import_record.get("type")
    module_name = import_record.get("module")
    imported_name = import_record.get("name")
    if import_type == "from":
        if module_name in module_map:
            return module_map[module_name]
        combined_module = f"{module_name}.{imported_name}"
        if combined_module in module_map:
            return module_map[combined_module]
'''
    failure = "test_import_resolution FAILED AssertionError: assert 'pkg/__init__.py' == 'pkg/cli.py'"
    result = BugAnalyzer().analyze(source, function_context="resolve_import", test_failures=[failure])
    rules = {item["rule_id"]: item for item in result.result["candidates"]}
    assert "IMPORT_SUBMODULE_SHADOWED" in rules
    assert "BEHAVIORAL_REGRESSION" in rules
    assert rules["BEHAVIORAL_REGRESSION"]["is_hypothesis"] is False


def test_code_review_flags_import_submodule_shadowing_in_added_diff():
    source = '''
def resolve_import(import_record, module_map):
    import_type = import_record.get("type")
    module_name = import_record.get("module")
    imported_name = import_record.get("name")
    if import_type == "from":
        if module_name in module_map:
            return module_map[module_name]
        combined_module = f"{module_name}.{imported_name}"
        if combined_module in module_map:
            return module_map[combined_module]
'''
    diff = "diff --git a/graph/import_resolver.py b/graph/import_resolver.py\nnew file mode 100644\n--- /dev/null\n+++ b/graph/import_resolver.py\n@@ -0,0 +1,11 @@\n" + "".join("+" + line + "\n" for line in source.strip("\n").splitlines())
    result = asyncio.run(CodeReviewerAgent().execute(AgentContext(diff_text=diff)))
    finding = next(item for item in result.findings if item["title"] == "Imported submodule shadowed by package resolution")
    assert finding["category"] == "correctness"
    assert result.data["approval_recommendation"] == "APPROVE_WITH_COMMENTS"


def test_generated_behavior_suite_catches_wrong_result(tmp_path):
    import subprocess, sys, os
    source = 'def add(a,b):\n    """>>> add(2,3)\n    5\n    """\n    return a+b\n\nasync def double(value):\n    return value*2\n\ndef positive(value):\n    if value < 0: raise ValueError("negative")\n    return value\n'
    path = tmp_path / "service.py"
    path.write_text(source)
    cases = [{"function":"add","args":[-2,3],"expected":1}, {"function":"double","args":[4],"expected":8}, {"function":"positive","args":[-1],"raises":"ValueError"}]
    result = asyncio.run(TestGeneratorAgent().execute(AgentContext(repo_path=str(tmp_path),target_files=["service.py"],metadata={"behavior_cases":cases})))
    generated = tmp_path / "test_generated.py"
    generated.write_text(result.data["primary_test_code"])
    env = dict(os.environ, PYTEST_DISABLE_PLUGIN_AUTOLOAD="1", PYTHONDONTWRITEBYTECODE="1")
    def run():
        return subprocess.run([sys.executable,"-m","pytest","-q",str(generated)],cwd=tmp_path,env=env,capture_output=True,text=True,timeout=30)
    valid = run()
    assert valid.returncode == 0, valid.stdout + valid.stderr
    path.write_text(source.replace("return a+b", "return a-b"))
    invalid = run()
    assert invalid.returncode == 1, invalid.stdout + invalid.stderr
    assert "test_behavior_0" in invalid.stdout
    assert "test_documented_behavior_0" in invalid.stdout


def test_multiline_changed_argument_is_reviewed():
    from app.agents.code_reviewer import CodeReviewerAgent
    diff = '--- a/auth.py\n+++ b/auth.py\n@@ -1,3 +1,3 @@\n payload = jwt.decode(\n     token,\n-    options={"verify_signature": True})\n+    options={"verify_signature": False})'
    result = asyncio.run(CodeReviewerAgent().execute(AgentContext(diff_text=diff)))
    assert result.data["approval_recommendation"] == "REJECT"
    assert any(f.get("rule_source") == "python_ast" for f in result.findings)
