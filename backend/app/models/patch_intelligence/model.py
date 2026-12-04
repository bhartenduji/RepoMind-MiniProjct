from typing import Optional, Any

try:
    import torch
    import torch.nn as nn
    HAVE_TORCH = True
except ImportError:
    torch = None
    nn = None
    HAVE_TORCH = False


if HAVE_TORCH:
    class HybridPatchClassifier(nn.Module):
        """Neural network combining tokenized diff sequence modeling with structural features."""

        def __init__(
            self,
            vocab_size: int = 5000,
            embed_dim: int = 64,
            num_features: int = 12,
            hidden_dim: int = 128,
            num_classes: int = 2,
            num_heads: int = 4,
            num_layers: int = 2,
            dropout: float = 0.1,
        ):
            super().__init__()
            self.embedding = nn.Embedding(vocab_size, embed_dim, padding_idx=0)
            encoder_layer = nn.TransformerEncoderLayer(
                d_model=embed_dim,
                nhead=num_heads,
                dim_feedforward=hidden_dim,
                dropout=dropout,
                batch_first=True,
            )
            self.transformer_encoder = nn.TransformerEncoder(encoder_layer, num_layers=num_layers)

            # Feature MLP branch
            self.feature_mlp = nn.Sequential(
                nn.Linear(num_features, 32),
                nn.ReLU(),
                nn.Dropout(dropout),
                nn.Linear(32, 32),
                nn.ReLU(),
            )

            # Head combining text + tabular signals
            combined_dim = embed_dim + 32
            self.classifier = nn.Sequential(
                nn.Linear(combined_dim, 64),
                nn.ReLU(),
                nn.Dropout(dropout),
                nn.Linear(64, num_classes),
            )

        def forward(self, input_ids: torch.Tensor, numeric_features: torch.Tensor) -> torch.Tensor:
            # Sequence branch: shape [batch, seq_len, embed_dim]
            embedded = self.embedding(input_ids)
            encoded = self.transformer_encoder(embedded)
            # Pool representation (CLS token at index 0 or mean pooling)
            text_repr = encoded[:, 0, :]

            # Tabular branch
            feat_repr = self.feature_mlp(numeric_features)

            # Concatenate and classify
            combined = torch.cat([text_repr, feat_repr], dim=-1)
            logits = self.classifier(combined)
            return logits

else:
    class HybridPatchClassifier:  # type: ignore
        def __init__(self, *args, **kwargs):
            pass


def create_model(
    vocab_size: int = 5000,
    num_features: int = 12,
    num_classes: int = 2,
    embed_dim: int = 64,
) -> Optional[Any]:
    if not HAVE_TORCH:
        return None
    return HybridPatchClassifier(
        vocab_size=vocab_size,
        embed_dim=embed_dim,
        num_features=num_features,
        num_classes=num_classes,
    )
