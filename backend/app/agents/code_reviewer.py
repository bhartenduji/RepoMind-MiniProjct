import ast
import re
from typing import Any
from app.agents.base import BaseAgent, AgentContext, AgentResult
from app.models.patch_intelligence.analyzer import PatchAnalyzer
from app.models.engineering_risk.analyzer import RiskAnalyzer
from app.models.security_checks import scan_correctness, scan_security


class CodeReviewerAgent(BaseAgent):
    def __init__(
        self,
        patch_analyzer: PatchAnalyzer | None = None,
        risk_analyzer: RiskAnalyzer | None = None,
    ):
        super().__init__(
            name="code_reviewer",
            description="Reviews diffs and code proposals for correctness, security, style, and potential regressions.",
        )
        self.patch_analyzer = patch_analyzer or PatchAnalyzer()
        self.risk_analyzer = risk_analyzer or RiskAnalyzer()

    async def execute(self, context: AgentContext) -> AgentResult:
        if context.code_snippet is not None and context.target_files:
            return self.review_source(context.target_files[0], context.code_snippet)
        diff_text = context.diff_text or ""
        if not diff_text.strip():
            return AgentResult(
                agent_name=self.name,
                status="degraded",
                warnings=["No proposed diff was supplied for review."],
                data={"patch_prediction": "unknown", "risk_score": None,
                      "risk_category": "UNKNOWN", "total_findings": 0,
                      "approval_recommendation": "REVIEW_REQUIRED"},
                next_recommended_action="provide_proposed_diff",
            )
        findings = []
        evidence = []

        # 1. Patch intelligence analysis
        patch_res = self.patch_analyzer.analyze(diff_text)
        prediction = patch_res.result.get("prediction", "unknown")
        features = patch_res.result.get("features", {})

        # 2. Engineering risk assessment
        risk_res = self.risk_analyzer.analyze(diff_text=diff_text)
        risk_score = risk_res.result.get("score", 0.0)
        risk_category = risk_res.result.get("category", "LOW")

        # 3. Line-by-line review of diff
        lines = diff_text.splitlines()
        current_file = "unknown"
        current_line = 0

        hunk_re = re.compile(r"^@@ -\d+(?:,\d+)? \+(\d+)(?:,\d+)? @@")
        file_re = re.compile(r"^\+\+\+ b/(.*?)$")

        for line in lines:
            fm = file_re.match(line)
            if fm:
                current_file = fm.group(1)
                continue

            hm = hunk_re.match(line)
            if hm:
                current_line = int(hm.group(1))
                continue

            if line.startswith("+") and not line.startswith("+++"):
                added_code = line[1:].strip()

                # Security check: hardcoded secrets or passwords
                if any(kw in added_code.lower() for kw in ["password =", "secret =", "api_key ="]):
                    findings.append({
                        "file": current_file,
                        "line_number": current_line,
                        "severity": "high",
                        "category": "security",
                        "title": "Potential hardcoded credential",
                        "description": f"Found potential credential assignment on line {current_line}",
                        "suggestion": "Extract sensitive values to environment variables.",
                    })

                if added_code.startswith(("#", "//")):
                    current_line += 1
                    continue

                security_rules = [
                    (r"(?:verify_signature|verify_exp)[\"']?\s*[:=]\s*False", "JWT verification disabled", "Keep signature and expiry verification enabled."),
                    (r"\beval\s*\(|\bexec\s*\(", "Dynamic code execution", "Avoid evaluating untrusted strings; use a bounded parser."),
                    (r"yaml\.unsafe_load\s*\(", "Unsafe YAML deserialization", "Use yaml.safe_load for untrusted YAML."),
                    (r"pickle\.loads?\s*\(", "Unsafe pickle deserialization", "Do not deserialize untrusted pickle data."),
                    (r"subprocess\.(?:run|call|Popen)\([^\n]*shell\s*=\s*True", "Shell command injection risk", "Pass an argument list and avoid shell=True for untrusted input."),
                ]
                for pattern, title, suggestion in security_rules:
                    if re.search(pattern, added_code, re.IGNORECASE):
                        findings.append({
                            "file": current_file,
                            "line_number": current_line,
                            "severity": "high",
                            "category": "security",
                            "title": title,
                            "description": f"Potentially unsafe security-sensitive code added on line {current_line}.",
                            "suggestion": suggestion,
                        })

                # Maintainability: bare except
                if added_code == "except:" or added_code.startswith("except:"):
                    findings.append({
                        "file": current_file,
                        "line_number": current_line,
                        "severity": "medium",
                        "category": "correctness",
                        "title": "Bare except clause",
                        "description": "Catching all exceptions can mask critical system errors.",
                        "suggestion": "Specify explicit exception types (e.g. `except Exception:`)",
                    })

                # Maintainability: print statement in library/backend code
                if added_code.startswith("print(") and "tests/" not in current_file:
                    findings.append({
                        "file": current_file,
                        "line_number": current_line,
                        "severity": "low",
                        "category": "maintainability",
                        "title": "Stdout print call in service code",
                        "description": "Direct print statement used instead of structured logger.",
                        "suggestion": "Use logger.info/warning instead of print.",
                    })

                current_line += 1
            elif not line.startswith("-"):
                current_line += 1

        from pathlib import Path
        from textwrap import dedent
        # Reconstruct each hunk's new-side code, retaining source line mapping.
        chunks, code_lines, line_map = [], [], []
        file_name, number = "unknown", 0
        for line in lines + ["@@ end"]:
            if line.startswith(("+++ ", "@@")):
                if code_lines: chunks.append((file_name, "\n".join(code_lines), line_map))
                code_lines, line_map = [], []
                if line.startswith("+++ b/"): file_name = line[6:]
                match = hunk_re.match(line)
                if match: number = int(match.group(1))
            elif line.startswith(("+", " ")) and not line.startswith("+++"):
                code_lines.append(line[1:]); line_map.append((number,line.startswith("+"))); number += 1
        for file_name, code, mapping in chunks:
            if not file_name.endswith(".py"): continue
            source = dedent(code)
            for finding in scan_security(source):
                offset = finding["line_number"] - 1
                if offset < len(mapping) and any(added for _, added in mapping[offset:finding.get("end_line", offset + 1)]):
                    finding.update(file=file_name, line_number=mapping[offset][0])
                    findings.append(finding)
            for finding in scan_correctness(source):
                offset = int(finding["line_number"]) - 1
                if offset < len(mapping) and any(added for _, added in mapping[offset:int(finding.get("end_line", offset + 1))]):
                    finding.update(file=file_name, line_number=mapping[offset][0])
                    findings.append(finding)
        # Whole-file AST context resolves aliases and multiline calls when the
        # selected repository already contains the proposed changes.
        if context.repo_path:
            root = Path(context.repo_path).resolve()
            changed = {(file, line) for file, _, mapping in chunks for line, added in mapping if added}
            for file_name in {file for file, _ in changed}:
                target = (root / file_name).resolve()
                if target.is_relative_to(root) and target.is_file() and target.stat().st_size < 1_000_000:
                    source = target.read_text(encoding="utf-8", errors="replace")
                    for finding in scan_security(source):
                        if any((file_name, line) in changed for line in range(finding["line_number"], finding.get("end_line", finding["line_number"]) + 1)):
                            finding["file"] = file_name
                            findings.append(finding)
                    for finding in scan_correctness(source):
                        if any((file_name, line) in changed for line in range(int(finding["line_number"]), int(finding.get("end_line", finding["line_number"])) + 1)):
                            finding["file"] = file_name
                            findings.append(finding)
        findings = list({(f["file"],f["line_number"],f["title"]): f for f in findings}.values())

        evidence.append({
            "patch_prediction": prediction,
            "risk_score": risk_score,
            "risk_category": risk_category,
            "lines_added": features.get("lines_added", 0),
            "lines_deleted": features.get("lines_deleted", 0),
        })

        is_critical = any(f["severity"] in ("critical", "high") and f["category"] == "security" for f in findings) or risk_category == "CRITICAL"
        status = "degraded" if is_critical else "success"

        return AgentResult(
            agent_name=self.name,
            status=status,
            findings=findings,
            evidence_references=evidence,
            data={
                "patch_prediction": prediction,
                "risk_score": risk_score,
                "risk_category": risk_category,
                "total_findings": len(findings),
                "approval_recommendation": "REJECT" if is_critical else ("APPROVE_WITH_COMMENTS" if findings else "APPROVE"),
            },
            next_recommended_action="propose_changes" if not is_critical else "diagnose_agent_failure",
        )

    def review_source(self, file: str, source: str) -> AgentResult:
        findings = [
            {"line_number": number, "severity": "high", "category": "correctness",
             "title": "Unresolved merge marker", "description": "This file still contains a Git conflict marker.",
             "suggestion": "Resolve the merge conflict and remove its markers."}
            for number, line in enumerate(source.splitlines(), 1)
            if line.startswith(("<<<<<<< ", ">>>>>>> ", "||||||| "))
        ]
        python = file.lower().endswith(".py")
        if python and not findings:
            try:
                tree = ast.parse(source)
            except (SyntaxError, ValueError) as exc:
                findings.append({
                    "line_number": getattr(exc, "lineno", None) or 1,
                    "severity": "high", "category": "correctness", "title": "Python syntax error",
                    "description": getattr(exc, "msg", str(exc)),
                    "suggestion": "Correct the syntax before running the rest of the review.",
                })
            else:
                findings.extend(scan_security(source))
                findings.extend(scan_correctness(source))
                findings.extend(
                    {"line_number": node.lineno, "severity": "medium", "category": "correctness",
                     "title": "Bare except clause", "description": "This handler catches every exception.",
                     "suggestion": "Catch the specific exceptions this handler can recover from."}
                    for node in ast.walk(tree)
                    if isinstance(node, ast.ExceptHandler) and node.type is None
                )
        for finding in findings:
            finding["file"] = file
        return AgentResult(
            agent_name=self.name,
            status="success",
            findings=sorted(findings, key=lambda finding: finding["line_number"]),
            data={"approval_recommendation": "REVIEW_REQUIRED"},
            warnings=[] if python else ["Source review supports Python rules and general merge conflict checks."],
        )
