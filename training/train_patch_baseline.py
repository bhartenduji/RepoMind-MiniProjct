"""Reproducible commit-separated patch model; no fabricated repository split."""
import sys, json, hashlib
from pathlib import Path
import joblib
from sklearn.pipeline import Pipeline
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.linear_model import LogisticRegression
from sklearn.model_selection import GroupShuffleSplit
from sklearn.metrics import accuracy_score, precision_score, recall_score, f1_score, confusion_matrix
ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "backend"))
from app.models.patch_intelligence.analyzer import PatchAnalyzer
rows = []
seen = {}
conflicts = set()
for split in ("train", "validation", "test"):
    for r in json.loads((ROOT / "data/processed/bug_classifier_splits" / (split + ".json")).read_text()):
        patch = r.get("patch", "").strip()
        if not patch: continue
        key = hashlib.sha256(patch.encode()).hexdigest()
        if key in seen and seen[key]["label"] != r["label"]: conflicts.add(key)
        seen.setdefault(key, r)
rows = [r for key, r in seen.items() if key not in conflicts]
groups = [r["commit_hash"] for r in rows]
train, rest = next(GroupShuffleSplit(n_splits=1, test_size=.3, random_state=42).split(rows, groups=groups))
val_i, test_i = next(GroupShuffleSplit(n_splits=1, test_size=.5, random_state=43).split(rest, groups=[groups[i] for i in rest]))
val, test = rest[val_i], rest[test_i]
def texts(indices): return [rows[i]["patch"] for i in indices]
def labels(indices): return [int(rows[i]["label"]) for i in indices]
def metrics(y, predictions):
    return {"accuracy": accuracy_score(y,predictions), "precision": precision_score(y,predictions,zero_division=0), "recall": recall_score(y,predictions,zero_division=0), "f1": f1_score(y,predictions,zero_division=0), "confusion_matrix": confusion_matrix(y,predictions).tolist()}
best, best_f1 = None, -1
for c in (.2, 1.0, 4.0):
    model = Pipeline([("text", TfidfVectorizer(ngram_range=(1,2), sublinear_tf=True, max_features=30000, token_pattern=r"(?u)\b\w+\b")), ("classifier", LogisticRegression(C=c, class_weight="balanced", max_iter=500, random_state=42))])
    model.fit(texts(train),labels(train))
    score = f1_score(labels(val), model.predict(texts(val)),zero_division=0)
    if score > best_f1: best,best_f1 = model,score
heuristic = PatchAnalyzer()
heuristic_preds = [int(heuristic.analyze(text).result["prediction"] == "bug_fix") for text in texts(val)]
def deployed_predictions(indices):
    predictions = []
    for text, probabilities in zip(texts(indices), best.predict_proba(texts(indices))):
        prediction = int(probabilities[1] >= .5)
        if .45 <= probabilities[1] <= .55:
            hint, confidence, _ = heuristic._heuristic_classify(text, heuristic.feature_extractor.extract_from_diff(text))
            if hint in ("bug_fix", "feature") and confidence >= .7:
                prediction = int(hint == "bug_fix")
        predictions.append(prediction)
    return predictions
report = {"split": "commit-separated, exact-patch-deduplicated", "counts": {"train":len(train),"validation":len(val),"test":len(test)}, "conflicting_labels_excluded": len(conflicts), "validation":metrics(labels(val),deployed_predictions(val)), "test":metrics(labels(test),deployed_predictions(test)), "classifier_only_test":metrics(labels(test),best.predict(texts(test))), "heuristic_validation":metrics(labels(val),heuristic_preds), "limitations":["Repository identifiers unavailable; this is not an unseen-repository evaluation.", "Dataset labels are inherited and have not been manually audited.", "No incident-outcome dataset exists for engineering-risk calibration.", "This does not establish superiority to the legacy neural model, whose training overlaps these commits."]}
report["promoted"] = report["validation"]["f1"] > report["heuristic_validation"]["f1"]
for folder in (ROOT/"artifacts/patch_model",ROOT/"backend/artifacts/patch_model"):
    folder.mkdir(parents=True,exist_ok=True)
    (folder/"evaluation_v2.json").write_text(json.dumps(report,indent=2))
    if report["promoted"]: joblib.dump(best,folder/"patch_classifier_v2.joblib")
print(json.dumps(report,indent=2))
