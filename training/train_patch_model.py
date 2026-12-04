"""
Production-grade Training Pipeline for RepoMind Patch Intelligence Model.
Trains a HybridPatchClassifier neural network combining DiffTokenizer sequence embeddings
with PatchFeatureExtractor structural/statistical features.
"""

import os
import sys
import json
import time
import math
from pathlib import Path
from typing import Dict, List, Tuple, Any

import torch
import torch.nn as nn
from torch.utils.data import Dataset, DataLoader
from sklearn.metrics import accuracy_score, precision_score, recall_score, f1_score, confusion_matrix

# Add backend directory to sys.path so we can import production modules
ROOT_DIR = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT_DIR / "backend"))

from app.models.patch_intelligence.tokenizer import DiffTokenizer
from app.models.patch_intelligence.feature_extractor import PatchFeatureExtractor
from app.models.patch_intelligence.model import HybridPatchClassifier


TRAIN_PATH = ROOT_DIR / "data" / "processed" / "bug_classifier_splits" / "train.json"
VAL_PATH = ROOT_DIR / "data" / "processed" / "bug_classifier_splits" / "validation.json"
TEST_PATH = ROOT_DIR / "data" / "processed" / "bug_classifier_splits" / "test.json"

ARTIFACT_DIRS = [
    ROOT_DIR / "backend" / "artifacts" / "patch_model",
    ROOT_DIR / "artifacts" / "patch_model",
]

MAX_SEQ_LENGTH = 128
BATCH_SIZE = 32
EPOCHS = 10
LEARNING_RATE = 1e-3
WEIGHT_DECAY = 1e-4
MAX_VOCAB_SIZE = 5000


class PatchDataset(Dataset):
    """PyTorch Dataset for git diffs and structural features."""

    def __init__(
        self,
        records: List[Dict[str, Any]],
        tokenizer: DiffTokenizer,
        feature_extractor: PatchFeatureExtractor,
        max_length: int = MAX_SEQ_LENGTH,
    ):
        self.records = records
        self.tokenizer = tokenizer
        self.feature_extractor = feature_extractor
        self.max_length = max_length

        self.input_ids = []
        self.features = []
        self.labels = []

        print(f"Preprocessing {len(records)} records...")
        for r in records:
            patch = r.get("patch") or ""
            label = int(r.get("label", 0))

            # Encode diff text into token IDs
            token_ids = self.tokenizer.encode(patch, max_length=self.max_length)
            self.input_ids.append(token_ids)

            # Extract 12 structural/statistical features
            feat = self.feature_extractor.extract_from_diff(patch).to_vector()
            self.features.append(feat)

            self.labels.append(label)

        self.input_ids = torch.tensor(self.input_ids, dtype=torch.long)
        self.features = torch.tensor(self.features, dtype=torch.float32)
        self.labels = torch.tensor(self.labels, dtype=torch.long)

    def __len__(self) -> int:
        return len(self.labels)

    def __getitem__(self, idx: int) -> Tuple[torch.Tensor, torch.Tensor, torch.Tensor]:
        return self.input_ids[idx], self.features[idx], self.labels[idx]


def load_dataset_records(path: Path) -> List[Dict[str, Any]]:
    with open(path, "r", encoding="utf-8") as f:
        return json.load(f)


def evaluate(
    model: nn.Module,
    loader: DataLoader,
    criterion: nn.Module,
    device: torch.device,
) -> Dict[str, Any]:
    model.eval()
    total_loss = 0.0
    all_preds = []
    all_labels = []
    all_probs = []

    with torch.no_grad():
        for input_ids, features, labels in loader:
            input_ids = input_ids.to(device)
            features = features.to(device)
            labels = labels.to(device)

            logits = model(input_ids, features)
            loss = criterion(logits, labels)
            total_loss += loss.item() * len(labels)

            probs = torch.softmax(logits, dim=-1)
            preds = torch.argmax(probs, dim=-1)

            all_preds.extend(preds.cpu().tolist())
            all_labels.extend(labels.cpu().tolist())
            all_probs.extend(probs[:, 1].cpu().tolist())

    n = len(all_labels)
    avg_loss = total_loss / n if n > 0 else 0.0
    acc = accuracy_score(all_labels, all_preds)
    prec = precision_score(all_labels, all_preds, zero_division=0)
    rec = recall_score(all_labels, all_preds, zero_division=0)
    f1 = f1_score(all_labels, all_preds, zero_division=0)
    cm = confusion_matrix(all_labels, all_preds).tolist()

    return {
        "loss": avg_loss,
        "accuracy": acc,
        "precision": prec,
        "recall": rec,
        "f1": f1,
        "confusion_matrix": cm,
    }


def train_patch_model():
    print("=" * 60)
    print("RepoMind Patch Intelligence Neural Model Training")
    print("=" * 60)

    # 1. Load data splits
    print(f"\n[1/6] Loading dataset splits from {TRAIN_PATH.parent}...")
    train_records = load_dataset_records(TRAIN_PATH)
    val_records = load_dataset_records(VAL_PATH)
    test_records = load_dataset_records(TEST_PATH)

    print(f"  - Train: {len(train_records)} records")
    print(f"  - Validation: {len(val_records)} records")
    print(f"  - Test: {len(test_records)} records")

    # 2. Build Vocabulary using DiffTokenizer
    print(f"\n[2/6] Building DiffTokenizer vocabulary (max_vocab={MAX_VOCAB_SIZE})...")
    tokenizer = DiffTokenizer()
    train_patches = [r.get("patch") or "" for r in train_records]
    tokenizer.build_vocab_from_corpus(train_patches, max_vocab_size=MAX_VOCAB_SIZE)
    vocab_size = len(tokenizer.token_to_id)
    print(f"  - Final vocabulary size: {vocab_size} tokens")

    # Save vocabulary to artifact directories
    for d in ARTIFACT_DIRS:
        d.mkdir(parents=True, exist_ok=True)
        tokenizer.save_vocab(d / "vocab.json")
    print(f"  - Vocabulary saved to: {[str(d / 'vocab.json') for d in ARTIFACT_DIRS]}")

    # 3. Create datasets and data loaders
    print("\n[3/6] Preprocessing and tokenizing features...")
    feature_extractor = PatchFeatureExtractor()

    train_dataset = PatchDataset(train_records, tokenizer, feature_extractor, max_length=MAX_SEQ_LENGTH)
    val_dataset = PatchDataset(val_records, tokenizer, feature_extractor, max_length=MAX_SEQ_LENGTH)
    test_dataset = PatchDataset(test_records, tokenizer, feature_extractor, max_length=MAX_SEQ_LENGTH)

    train_loader = DataLoader(train_dataset, batch_size=BATCH_SIZE, shuffle=True)
    val_loader = DataLoader(val_dataset, batch_size=BATCH_SIZE * 2, shuffle=False)
    test_loader = DataLoader(test_dataset, batch_size=BATCH_SIZE * 2, shuffle=False)

    # 4. Instantiate Model & Loss
    print("\n[4/6] Initializing HybridPatchClassifier...")
    device = torch.device("cuda" if torch.cuda.is_available() else "cpu")
    print(f"  - Compute Device: {device}")

    model = HybridPatchClassifier(
        vocab_size=vocab_size,
        embed_dim=64,
        num_features=12,
        hidden_dim=128,
        num_classes=2,
        num_heads=4,
        num_layers=2,
        dropout=0.1,
    ).to(device)

    # Compute class weights for imbalanced classification
    train_labels = [r["label"] for r in train_records]
    count_0 = sum(1 for y in train_labels if y == 0)
    count_1 = sum(1 for y in train_labels if y == 1)
    total_samples = len(train_labels)
    weight_0 = total_samples / (2.0 * max(1, count_0))
    weight_1 = total_samples / (2.0 * max(1, count_1))
    class_weights = torch.tensor([weight_0, weight_1], dtype=torch.float32).to(device)
    print(f"  - Class distribution: Non-Bug={count_0}, Bug-Fix={count_1}")
    print(f"  - Class weights: [{weight_0:.3f}, {weight_1:.3f}]")

    criterion = nn.CrossEntropyLoss(weight=class_weights)
    optimizer = torch.optim.AdamW(model.parameters(), lr=LEARNING_RATE, weight_decay=WEIGHT_DECAY)
    scheduler = torch.optim.lr_scheduler.CosineAnnealingLR(optimizer, T_max=EPOCHS)

    # 5. Training Loop with Early Checkpointing
    print(f"\n[5/6] Training for {EPOCHS} epochs...")
    best_val_f1 = 0.0
    best_state_dict = None
    start_time = time.time()

    for epoch in range(1, EPOCHS + 1):
        epoch_start = time.time()
        model.train()
        train_loss = 0.0

        for input_ids, features, labels in train_loader:
            input_ids = input_ids.to(device)
            features = features.to(device)
            labels = labels.to(device)

            optimizer.zero_grad()
            logits = model(input_ids, features)
            loss = criterion(logits, labels)
            loss.backward()

            # Clip gradients to avoid exploding gradients
            nn.utils.clip_grad_norm_(model.parameters(), max_norm=1.0)
            optimizer.step()

            train_loss += loss.item() * len(labels)

        scheduler.step()
        avg_train_loss = train_loss / len(train_dataset)

        # Evaluate on validation set
        val_metrics = evaluate(model, val_loader, criterion, device)
        epoch_time = time.time() - epoch_start

        print(
            f"  Epoch {epoch:02d}/{EPOCHS:02d} [{epoch_time:.1f}s] - "
            f"Train Loss: {avg_train_loss:.4f} | "
            f"Val Loss: {val_metrics['loss']:.4f} | "
            f"Val Acc: {val_metrics['accuracy']:.4f} | "
            f"Val Prec: {val_metrics['precision']:.4f} | "
            f"Val Rec: {val_metrics['recall']:.4f} | "
            f"Val F1: {val_metrics['f1']:.4f}"
        )

        if val_metrics["f1"] > best_val_f1:
            best_val_f1 = val_metrics["f1"]
            best_state_dict = {k: v.cpu().clone() for k, v in model.state_dict().items()}
            print(f"    * New best validation F1 score: {best_val_f1:.4f}")

    total_time = time.time() - start_time
    print(f"\nTraining completed in {total_time:.1f} seconds.")

    # Load best checkpoint
    if best_state_dict is not None:
        model.load_state_dict(best_state_dict)

    # 6. Held-out Test Set Evaluation
    print("\n[6/6] Evaluating on held-out test set...")
    test_metrics = evaluate(model, test_loader, criterion, device)

    print("=" * 60)
    print("FINAL TEST SET PERFORMANCE EVALUATION")
    print("=" * 60)
    print(f"Test Accuracy:  {test_metrics['accuracy'] * 100:.2f}%")
    print(f"Test Precision: {test_metrics['precision'] * 100:.2f}%")
    print(f"Test Recall:    {test_metrics['recall'] * 100:.2f}%")
    print(f"Test F1 Score:  {test_metrics['f1'] * 100:.2f}%")
    print(f"Confusion Matrix (Rows=True, Cols=Pred):")
    print(f"  [TN={test_metrics['confusion_matrix'][0][0]}, FP={test_metrics['confusion_matrix'][0][1]}]")
    print(f"  [FN={test_metrics['confusion_matrix'][1][0]}, TP={test_metrics['confusion_matrix'][1][1]}]")

    # Save model checkpoints & metrics
    save_payload = {
        "timestamp": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
        "model_architecture": "HybridPatchClassifier",
        "vocab_size": vocab_size,
        "num_features": 12,
        "max_seq_length": MAX_SEQ_LENGTH,
        "metrics": {
            "test_accuracy": test_metrics["accuracy"],
            "test_precision": test_metrics["precision"],
            "test_recall": test_metrics["recall"],
            "test_f1": test_metrics["f1"],
            "confusion_matrix": test_metrics["confusion_matrix"],
            "best_val_f1": best_val_f1,
        },
    }

    for d in ARTIFACT_DIRS:
        ckpt_path = d / "patch_classifier.pt"
        metrics_path = d / "metrics.json"

        torch.save(best_state_dict or model.state_dict(), ckpt_path)
        with open(metrics_path, "w", encoding="utf-8") as f:
            json.dump(save_payload, f, indent=2)
        print(f"Saved checkpoint: {ckpt_path}")

    print("\nPatch Intelligence model build complete!")
    return save_payload


if __name__ == "__main__":
    train_patch_model()
