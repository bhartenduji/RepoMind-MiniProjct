import json
import re
from pathlib import Path
from typing import Optional


SPECIAL_TOKENS = ["[PAD]", "[UNK]", "[CLS]", "[SEP]", "[ADD]", "[DEL]", "[CONTEXT]"]


class DiffTokenizer:
    """Specialized tokenizer for unified diffs with line-intent prefix tokens."""

    def __init__(self, vocab: Optional[dict[str, int]] = None):
        if vocab:
            self.token_to_id = vocab
            self.id_to_token = {v: k for k, v in vocab.items()}
        else:
            self.token_to_id = {token: idx for idx, token in enumerate(SPECIAL_TOKENS)}
            self.id_to_token = {idx: token for token, idx in self.token_to_id.items()}

        self.pad_token_id = self.token_to_id["[PAD]"]
        self.unk_token_id = self.token_to_id["[UNK]"]
        self.cls_token_id = self.token_to_id["[CLS]"]
        self.sep_token_id = self.token_to_id["[SEP]"]

        self._split_regex = re.compile(r"([A-Za-z0-9_]+|[^\s\w])")

    def _tokenize_line(self, line: str) -> list[str]:
        tokens: list[str] = []
        if line.startswith("+") and not line.startswith("+++"):
            tokens.append("[ADD]")
            text = line[1:]
        elif line.startswith("-") and not line.startswith("---"):
            tokens.append("[DEL]")
            text = line[1:]
        elif line.startswith("@@"):
            tokens.append("[CONTEXT]")
            text = line
        else:
            tokens.append("[CONTEXT]")
            text = line

        sub_tokens = self._split_regex.findall(text)
        tokens.extend(sub_tokens)
        return tokens

    def build_vocab_from_corpus(self, corpus: list[str], max_vocab_size: int = 5000) -> None:
        freq: dict[str, int] = {}
        for text in corpus:
            for line in text.splitlines():
                for token in self._tokenize_line(line):
                    if token not in SPECIAL_TOKENS:
                        freq[token] = freq.get(token, 0) + 1

        sorted_tokens = sorted(freq.items(), key=lambda x: x[1], reverse=True)
        limit = max_vocab_size - len(SPECIAL_TOKENS)

        self.token_to_id = {token: idx for idx, token in enumerate(SPECIAL_TOKENS)}
        for token, _ in sorted_tokens[:limit]:
            self.token_to_id[token] = len(self.token_to_id)
        self.id_to_token = {v: k for k, v in self.token_to_id.items()}

    def encode(self, diff_text: str, max_length: int = 256) -> list[int]:
        tokens = ["[CLS]"]
        for line in diff_text.splitlines():
            line_tokens = self._tokenize_line(line)
            tokens.extend(line_tokens)
            if len(tokens) >= max_length - 1:
                break

        tokens = tokens[: max_length - 1]
        tokens.append("[SEP]")

        token_ids = [self.token_to_id.get(tok, self.unk_token_id) for tok in tokens]

        # Pad to max_length
        if len(token_ids) < max_length:
            token_ids.extend([self.pad_token_id] * (max_length - len(token_ids)))

        return token_ids

    def decode(self, token_ids: list[int]) -> str:
        words = []
        for tid in token_ids:
            if tid == self.pad_token_id or tid == self.cls_token_id:
                continue
            if tid == self.sep_token_id:
                break
            tok = self.id_to_token.get(tid, "[UNK]")
            words.append(tok)
        return " ".join(words)

    def save_vocab(self, path: Path | str) -> None:
        p = Path(path)
        p.parent.mkdir(parents=True, exist_ok=True)
        with open(p, "w", encoding="utf-8") as f:
            json.dump(self.token_to_id, f, indent=2)

    def load_vocab(self, path: Path | str) -> None:
        p = Path(path)
        with open(p, "r", encoding="utf-8") as f:
            self.token_to_id = json.load(f)
            self.id_to_token = {v: k for k, v in self.token_to_id.items()}
