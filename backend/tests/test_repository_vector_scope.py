import pytest

from app.knowledge.vector.faiss_store import FAISSVectorStore, VectorRecord


@pytest.mark.asyncio
async def test_vector_search_ranks_only_the_selected_repository(tmp_path):
    store = FAISSVectorStore(tmp_path, dimension=2)
    common = [
        VectorRecord(f"other-{i}", "other", "unrelated", "source_code", embedding=[1.0, 0.0])
        for i in range(60)
    ]
    target = VectorRecord("target", "selected", "desired", "source_code", embedding=[0.5, 0.5])
    await store.add_records([*common, target])

    results = await store.search([1.0, 0.0], top_k=1, filters={"repository_id": "selected"})

    assert [result.record.id for result in results] == ["target"]
