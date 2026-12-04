from pathlib import Path
from typing import Optional
from app.models.registry import ModelResult
from .feature_extractor import PatchFeatureExtractor, PatchFeatures
from .tokenizer import DiffTokenizer
from .model import create_model


class PatchAnalyzer:
    """Analyzes unified diffs to classify patch intent and extract structural patch features."""

    def __init__(
        self,
        checkpoint_path: Optional[str] = None,
        vocab_path: Optional[str] = None,
    ):
        self.checkpoint_path = checkpoint_path
        self.vocab_path = vocab_path
        self.feature_extractor = PatchFeatureExtractor()
        self.tokenizer = DiffTokenizer()
        self.model = None
        self.linear_model = None
        self.evaluation = None
        if checkpoint_path:
            candidate = Path(checkpoint_path).parent / "patch_classifier_v2.joblib"
            if candidate.exists():
                import joblib, json
                try:
                    self.linear_model = joblib.load(candidate)
                except Exception:
                    self.linear_model = None
                if self.linear_model is not None:
                    try:
                        self.evaluation = json.loads(candidate.with_name("evaluation_v2.json").read_text(encoding="utf-8"))
                    except (OSError, ValueError):
                        pass

        if self.vocab_path and Path(self.vocab_path).exists():
            try:
                self.tokenizer.load_vocab(self.vocab_path)
            except Exception:
                pass

        if self.linear_model is None and self.checkpoint_path and Path(self.checkpoint_path).exists():
            try:
                vocab_size = len(self.tokenizer.token_to_id) if hasattr(self.tokenizer, "token_to_id") and self.tokenizer.token_to_id else 5000
                self.model = create_model(vocab_size=vocab_size, num_features=12, num_classes=2, embed_dim=64)
                # If torch and checkpoint exist, load weights
                import torch
                state_dict = torch.load(self.checkpoint_path, map_location="cpu")
                if self.model and hasattr(self.model, "load_state_dict"):
                    self.model.load_state_dict(state_dict)
                    self.model.eval()
            except Exception:
                self.model = None

    def analyze(self, diff_text: str) -> ModelResult:
        features = self.feature_extractor.extract_from_diff(diff_text)
        is_trained = self.model is not None and self.checkpoint_path is not None

        evidence = [
            {"type": "lines_added", "value": features.lines_added},
            {"type": "lines_deleted", "value": features.lines_deleted},
            {"type": "files_changed", "value": features.files_changed},
            {"type": "languages", "value": features.languages_affected},
        ]

        probabilities = None
        if self.linear_model is not None:
            try:
                probabilities = self.linear_model.predict_proba([diff_text])[0].tolist()
            except (TypeError, ValueError, RuntimeError):
                pass
        if probabilities is not None:
            prediction = "bug_fix" if probabilities[1] >= .5 else "non_bug_fix"
            confidence = max(probabilities)
            if .45 <= probabilities[1] <= .55:
                hint, hint_confidence, reason = self._heuristic_classify(diff_text, features)
                if hint in ("bug_fix", "feature") and hint_confidence >= .7:
                    prediction = "bug_fix" if hint == "bug_fix" else "non_bug_fix"
                    confidence = hint_confidence
                    evidence.append({"type": "ambiguous_classifier_tiebreak", "value": reason, "raw_bug_probability": probabilities[1]})
            return ModelResult(model_name="patch_intelligence", model_version="0.2.0-tfidf-logistic", status="success", confidence=confidence, evidence=evidence, result={"prediction": prediction, "probabilities": probabilities, "is_heuristic": False, "method": "tfidf_logistic_classifier", "features": features.__dict__, "evaluation": self.evaluation}, warnings=["Prediction confidence is not measured accuracy; see held-out evaluation limitations."])

        if is_trained:
            # Inference via neural model
            try:
                import torch
                token_ids = self.tokenizer.encode(diff_text, max_length=128)
                tokens_tensor = torch.tensor([token_ids], dtype=torch.long)
                feat_tensor = torch.tensor([features.to_vector()], dtype=torch.float32)

                with torch.no_grad():
                    logits = self.model(tokens_tensor, feat_tensor)
                    probs = torch.softmax(logits, dim=-1).squeeze(0).tolist()

                is_bug_fix = probs[1] > probs[0] if len(probs) > 1 else False
                prediction = "bug_fix" if is_bug_fix else "non_bug_fix"
                confidence = max(probs) if probs else 0.5

                return ModelResult(
                    model_name="patch_intelligence",
                    model_version="0.1.0-trained",
                    status="success",
                    confidence=confidence,
                    evidence=evidence,
                    result={
                        "prediction": prediction,
                        "probabilities": probs,
                        "is_heuristic": False,
                        "method": "hybrid_neural_classifier",
                        "features": features.__dict__,
                    },
                )
            except Exception as e:
                # Fallback to heuristic on execution error
                pass

        # Heuristic Classifier Baseline
        prediction, confidence, reasoning = self._heuristic_classify(diff_text, features)
        evidence.append({"type": "heuristic_reasoning", "value": reasoning})

        return ModelResult(
            model_name="patch_intelligence",
            model_version="0.1.0-heuristic",
            status="success",
            confidence=confidence,
            evidence=evidence,
            result={
                "prediction": prediction,
                "is_heuristic": True,
                "method": "rule_based_heuristic",
                "reasoning": reasoning,
                "features": features.__dict__,
            },
            warnings=["Using patch rules because trained inference did not return a prediction."],
        )

    def _heuristic_classify(self, diff_text: str, features: PatchFeatures) -> tuple[str, float, str]:
        diff_lower = diff_text.lower()

        # Check pure test changes
        if features.has_test_changes and features.files_changed > 0:
            all_tests = all(
                any(tp in p.lower() for tp in ["test", "spec", "tests/"])
                for p in features.file_paths
            )
            if all_tests:
                return "test", 0.95, "Only test files were modified"

        # Check pure documentation changes
        if features.has_doc_changes:
            all_docs = all(
                p.endswith((".md", ".rst", ".txt", ".adoc")) or "docs/" in p.lower()
                for p in features.file_paths
            )
            if all_docs:
                return "documentation", 0.95, "Only documentation files were modified"

        # Check pure config changes
        if features.has_config_changes:
            all_config = all(
                p.endswith((".json", ".yaml", ".yml", ".toml", ".ini", ".cfg", ".xml", ".env"))
                for p in features.file_paths
            )
            if all_config:
                return "configuration", 0.90, "Only configuration files were modified"

        # Keyword checks in diff
        bug_keywords = ["fix", "bug", "error", "patch", "resolv", "issue", "crash", "nullpointer", "exception"]
        feat_keywords = ["feat", "feature", "add", "new", "implement", "create", "support"]
        refactor_keywords = ["refactor", "rename", "move", "extract", "clean", "simplify"]

        bug_hits = sum(1 for kw in bug_keywords if kw in diff_lower)
        feat_hits = sum(1 for kw in feat_keywords if kw in diff_lower)
        refactor_hits = sum(1 for kw in refactor_keywords if kw in diff_lower)

        if bug_hits > feat_hits and bug_hits > refactor_hits:
            conf = min(0.6 + 0.08 * bug_hits, 0.88)
            return "bug_fix", conf, f"Found {bug_hits} bug-related keywords in diff"

        if feat_hits > bug_hits and feat_hits > refactor_hits:
            conf = min(0.6 + 0.08 * feat_hits, 0.88)
            return "feature", conf, f"Found {feat_hits} feature-related keywords in diff"

        if refactor_hits > 0:
            conf = min(0.55 + 0.08 * refactor_hits, 0.85)
            return "refactoring", conf, f"Found {refactor_hits} refactoring keywords in diff"

        # General size heuristic
        if features.lines_added > 0 and features.lines_deleted == 0:
            return "feature", 0.55, "Pure additive changes with no deletions"

        return "unknown", 0.50, "Insufficient distinctive patterns found; classified as unknown"
