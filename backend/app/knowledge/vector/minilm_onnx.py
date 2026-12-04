"""CPU inference for the pinned all-MiniLM-L6-v2 encoder in the Azure image."""
from pathlib import Path

import numpy as np
import onnxruntime as ort
from tokenizers import Tokenizer


class MiniLMOnnx:
    def __init__(self, directory: Path):
        self.tokenizer = Tokenizer.from_file(str(directory / "tokenizer.json"))
        self.tokenizer.enable_truncation(max_length=256)
        self.tokenizer.enable_padding(pad_id=0, pad_token="[PAD]")
        options = ort.SessionOptions()
        options.intra_op_num_threads = 2
        options.inter_op_num_threads = 1
        self.session = ort.InferenceSession(
            str(directory / "model.onnx"), sess_options=options, providers=["CPUExecutionProvider"]
        )

    def encode(self, texts: list[str]) -> list[list[float]]:
        vectors = []
        for start in range(0, len(texts), 32):
            batch = self.tokenizer.encode_batch([text.strip() for text in texts[start:start + 32]])
            mask = np.asarray([item.attention_mask for item in batch], dtype=np.int64)
            inputs = {
                "input_ids": np.asarray([item.ids for item in batch], dtype=np.int64),
                "token_type_ids": np.asarray([item.type_ids for item in batch], dtype=np.int64),
                "attention_mask": mask,
            }
            tokens, = self.session.run(["last_hidden_state"], inputs)
            weights = mask[:, :, None].astype(np.float32)
            means = (tokens * weights).sum(axis=1) / weights.sum(axis=1).clip(min=1)
            normalized = means / np.linalg.norm(means, axis=1, keepdims=True).clip(min=1e-12)
            vectors.extend(normalized.tolist())
        return vectors
