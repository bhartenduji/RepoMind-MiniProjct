import json

import torch

from torch.utils.data import Dataset, DataLoader
from tokenizers import Tokenizer


TOKENIZER_PATH = (
    "data/processed/code_tokenizer/tokenizer.json"
)

TRAIN_PATH = (
    "data/processed/bug_classifier_splits/train.json"
)

VAL_PATH = (
    "data/processed/bug_classifier_splits/validation.json"
)

TEST_PATH = (
    "data/processed/bug_classifier_splits/test.json"
)


MAX_LENGTH = 256
BATCH_SIZE = 8


def load_json(path):
    with open(
        path,
        "r",
        encoding="utf-8"
    ) as file:
        return json.load(file)


class BugPatchDataset(Dataset):

    def __init__(
        self,
        records,
        tokenizer,
        max_length=256
    ):

        self.records = records
        self.tokenizer = tokenizer
        self.max_length = max_length

        vocab = tokenizer.get_vocab()

        self.pad_id = vocab[
            "<PAD>"
        ]

        self.bos_id = vocab[
            "<BOS>"
        ]

        self.eos_id = vocab[
            "<EOS>"
        ]

    def __len__(self):

        return len(
            self.records
        )

    def encode_patch(
        self,
        patch
    ):

        if patch is None:
            patch = ""

        encoded = self.tokenizer.encode(
            patch
        )

        token_ids = encoded.ids

        # Add BOS / EOS
        token_ids = (
            [self.bos_id]
            +
            token_ids
            +
            [self.eos_id]
        )

        # Truncate
        if len(token_ids) > self.max_length:

            token_ids = token_ids[
                :self.max_length
            ]

            # Ensure final token is EOS
            token_ids[-1] = (
                self.eos_id
            )

        attention_mask = [
            1
            for _ in token_ids
        ]

        # Padding
        padding_length = (
            self.max_length
            -
            len(token_ids)
        )

        if padding_length > 0:

            token_ids.extend(
                [
                    self.pad_id
                ]
                *
                padding_length
            )

            attention_mask.extend(
                [
                    0
                ]
                *
                padding_length
            )

        return (
            token_ids,
            attention_mask
        )

    def __getitem__(
        self,
        index
    ):

        record = self.records[
            index
        ]

        patch = record.get(
            "patch",
            ""
        )

        label = record[
            "label"
        ]

        (
            input_ids,
            attention_mask
        ) = self.encode_patch(
            patch
        )

        return {
            "input_ids": torch.tensor(
                input_ids,
                dtype=torch.long
            ),

            "attention_mask": torch.tensor(
                attention_mask,
                dtype=torch.long
            ),

            "label": torch.tensor(
                label,
                dtype=torch.long
            ),
        }


def create_dataloader(
    dataset_path,
    tokenizer,
    batch_size,
    shuffle=False
):

    records = load_json(
        dataset_path
    )

    dataset = BugPatchDataset(
        records,
        tokenizer,
        max_length=MAX_LENGTH
    )

    dataloader = DataLoader(
        dataset,
        batch_size=batch_size,
        shuffle=shuffle
    )

    return (
        dataset,
        dataloader
    )


if __name__ == "__main__":

    print(
        "\nLoading tokenizer..."
    )

    tokenizer = Tokenizer.from_file(
        TOKENIZER_PATH
    )

    print(
        f"Vocabulary size: "
        f"{tokenizer.get_vocab_size()}"
    )

    print(
        "\nCreating training DataLoader..."
    )

    train_dataset, train_loader = (
        create_dataloader(
            TRAIN_PATH,
            tokenizer,
            BATCH_SIZE,
            shuffle=True
        )
    )

    print(
        f"Training records: "
        f"{len(train_dataset)}"
    )

    print(
        f"Batches: "
        f"{len(train_loader)}"
    )

    batch = next(
        iter(
            train_loader
        )
    )

    print(
        "\nBatch Test"
    )

    print(
        "-------------------------"
    )

    print(
        "input_ids shape:"
    )

    print(
        batch[
            "input_ids"
        ].shape
    )

    print(
        "attention_mask shape:"
    )

    print(
        batch[
            "attention_mask"
        ].shape
    )

    print(
        "label shape:"
    )

    print(
        batch[
            "label"
        ].shape
    )

    print(
        "\nFirst labels:"
    )

    print(
        batch[
            "label"
        ]
    )

    print(
        "\nFirst sequence IDs:"
    )

    print(
        batch[
            "input_ids"
        ][0][:50]
    )

    print(
        "\nFirst attention mask:"
    )

    print(
        batch[
            "attention_mask"
        ][0][:50]
    )