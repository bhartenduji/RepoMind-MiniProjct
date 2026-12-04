import math
from dataclasses import dataclass, field
from typing import Optional, Any
from app.models.registry import ModelResult
from app.models.patch_intelligence.feature_extractor import PatchFeatureExtractor, PatchFeatures


@dataclass
class SignalValue:
    name: str
    raw_value: float
    normalized_value: float
    weight: float
    description: str


SIGNAL_WEIGHTS = {
    "patch_size": 0.20,
    "file_count": 0.15,
    "test_coverage": 0.20,
    "dependency_centrality": 0.15,
    "churn": 0.10,
    "complexity": 0.10,
    "bug_history": 0.10,
}


class RiskAnalyzer:
    """Computes an explainable, multi-factor engineering risk score for proposed code changes."""

    def __init__(self, weights: Optional[dict[str, float]] = None):
        self.weights = weights or SIGNAL_WEIGHTS
        self.feature_extractor = PatchFeatureExtractor()

    def analyze(
        self,
        diff_text: Optional[str] = None,
        features: Optional[PatchFeatures] = None,
        dependency_centrality: float = 0.0,
        churn_score: float = 0.0,
        complexity_score: float = 0.0,
        bug_history_score: float = 0.0,
    ) -> ModelResult:
        if features is None and diff_text is not None:
            features = self.feature_extractor.extract_from_diff(diff_text)
        elif features is None:
            features = PatchFeatures()

        signals: dict[str, SignalValue] = {}

        # 1. Patch size score: logarithmic normalization (10 lines -> ~0.2, 500 lines -> ~0.75, 2000 lines -> 1.0)
        total_lines = features.lines_added + features.lines_deleted
        raw_size = float(total_lines)
        norm_size = min(math.log10(max(raw_size, 1.0)) / 3.3, 1.0)
        signals["patch_size"] = SignalValue(
            name="patch_size",
            raw_value=raw_size,
            normalized_value=round(norm_size, 3),
            weight=self.weights["patch_size"],
            description=f"Total lines altered ({total_lines} lines)",
        )

        # 2. File count score (1 file -> 0.1, 10+ files -> 1.0)
        raw_files = float(features.files_changed)
        norm_files = min(raw_files / 10.0, 1.0)
        signals["file_count"] = SignalValue(
            name="file_count",
            raw_value=raw_files,
            normalized_value=round(norm_files, 3),
            weight=self.weights["file_count"],
            description=f"Number of distinct files modified ({features.files_changed} files)",
        )

        # 3. Test coverage signal (no test changes when modifying source -> high risk 0.9, has tests -> 0.1)
        has_tests = features.has_test_changes
        norm_test = 0.1 if has_tests else (0.85 if features.files_changed > 0 else 0.0)
        signals["test_coverage"] = SignalValue(
            name="test_coverage",
            raw_value=1.0 if has_tests else 0.0,
            normalized_value=round(norm_test, 3),
            weight=self.weights["test_coverage"],
            description="Changes accompanied by matching test suite modifications" if has_tests else "No test suite modifications detected for change",
        )

        # 4. Dependency centrality (from graph)
        norm_centrality = min(max(dependency_centrality, 0.0), 1.0)
        signals["dependency_centrality"] = SignalValue(
            name="dependency_centrality",
            raw_value=dependency_centrality,
            normalized_value=round(norm_centrality, 3),
            weight=self.weights["dependency_centrality"],
            description="Graph centrality of altered modules in repository dependency DAG",
        )

        # 5. Churn score (git history frequency)
        norm_churn = min(max(churn_score, 0.0), 1.0)
        signals["churn"] = SignalValue(
            name="churn",
            raw_value=churn_score,
            normalized_value=round(norm_churn, 3),
            weight=self.weights["churn"],
            description="Historical revision frequency / volatility of modified files",
        )

        # 6. Complexity signal
        norm_complexity = min(max(complexity_score, 0.0), 1.0)
        signals["complexity"] = SignalValue(
            name="complexity",
            raw_value=complexity_score,
            normalized_value=round(norm_complexity, 3),
            weight=self.weights["complexity"],
            description="Cyclomatic / branch complexity score of modified code paths",
        )

        # 7. Bug history signal
        norm_bug_hist = min(max(bug_history_score, 0.0), 1.0)
        signals["bug_history"] = SignalValue(
            name="bug_history",
            raw_value=bug_history_score,
            normalized_value=round(norm_bug_hist, 3),
            weight=self.weights["bug_history"],
            description="Prior defect frequency and bug-fix density for affected files",
        )

        # Calculate final weighted score
        total_weight = sum(s.weight for s in signals.values())
        raw_weighted_score = sum(s.normalized_value * s.weight for s in signals.values())
        final_score = round(raw_weighted_score / total_weight, 3) if total_weight > 0 else 0.0

        # A security-sensitive regression must not disappear inside an average
        # dominated by patch size. Keep the weighted estimate as evidence.
        weighted_score = final_score
        import re
        security_flags = []
        for line in (diff_text or "").splitlines():
            if line.startswith("+") and not line.startswith("+++") and not line[1:].lstrip().startswith("#"):
                if re.search(r"(?:verify_signature|verify_exp)[\"']?\s*[:=]\s*False", line):
                    security_flags.append("JWT verification disabled in added code")
        from app.models.security_checks import scan_security
        from textwrap import dedent
        added_source = "\n".join(line[1:] for line in (diff_text or "").splitlines() if line.startswith("+") and not line.startswith("+++"))
        security_flags.extend(f["title"] for f in scan_security(dedent(added_source)))
        if security_flags: final_score = max(final_score, 0.8)

        # Categorize
        if final_score < 0.3:
            category = "LOW"
        elif final_score < 0.6:
            category = "MEDIUM"
        elif final_score < 0.8:
            category = "HIGH"
        else:
            category = "CRITICAL"

        evidence = [
            {"weighted_score_before_security_floor": weighted_score},
            {"security_flags": security_flags},
            {"final_score": final_score},
            {"category": category},
            {"total_lines": total_lines},
            {"has_tests": has_tests},
        ]

        return ModelResult(
            model_name="engineering_risk",
            model_version="0.1.0-heuristic-weighted",
            status="success",
            confidence=None,
            evidence=evidence,
            result={
                "score": final_score,
                "category": category,
                "signals": {
                    k: {
                        "name": v.name,
                        "raw_value": v.raw_value,
                        "normalized_value": v.normalized_value,
                        "weight": v.weight,
                        "description": v.description,
                    }
                    for k, v in signals.items()
                },
                "is_heuristic": True,
                "model_version": "0.1.0-heuristic-weighted",
                "limitations": [
                    "Heuristic baseline; not calibrated against labeled production incident datasets.",
                    "Test-file presence is not measured coverage. Commit-message matches are defect-history proxies. Missing history is not evidence of safety."
                ],
            },
        )
