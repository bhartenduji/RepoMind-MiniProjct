import asyncio
import os
import unittest

import numpy as np

from app.knowledge.vector.embeddings import EmbeddingService


@unittest.skipUnless(os.environ.get("REPOMIND_MINILM_ONNX_DIR"), "requires the packaged Azure encoder")
class AzureMiniLMTests(unittest.TestCase):
    def test_padding_truncation_and_batch_boundaries_match_reference(self):
        service = EmbeddingService(model_name="all-MiniLM-L6-v2")
        self.assertIsNotNone(service._onnx)
        texts = [" GitHub OAuth callback verifies an email ", "repo " * 400 + "tail", ""]
        vectors = np.array(asyncio.run(service.embed_batch(texts * 11)))
        self.assertEqual(vectors.shape, (33, 384))
        np.testing.assert_allclose(np.linalg.norm(vectors, axis=1), 1.0, atol=1e-6)
        # First five components from full-precision SentenceTransformer at the packaged revision.
        reference = [
            [-0.03638276, 0.01294695, -0.04543271, -0.00045044, 0.05998031],
            [-0.05741525, -0.08800361, -0.06117460, -0.01422107, -0.08602662],
            [-0.11883842, 0.04829866, -0.00254807, -0.01101118, 0.05195080],
        ]
        np.testing.assert_allclose(vectors[:, :5], reference * 11, atol=1e-6)
