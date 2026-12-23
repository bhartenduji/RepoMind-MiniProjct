import pytest
import tempfile
from pathlib import Path
import math

from sqlalchemy.ext.asyncio import create_async_engine, AsyncSession, async_sessionmaker
from sqlalchemy import select

from app.db.engine import Base
from app.db.models import RepositoryModel, FileModel, SymbolModel
from app.schemas.repository import RepositoryStatus
from app.knowledge.graph.interface import GraphNode, GraphEdge
from app.knowledge.graph.networkx_store import NetworkXGraphStore
from app.knowledge.graph.builder import GraphBuilder
from app.knowledge.vector.faiss_store import FAISSVectorStore, VectorRecord
from app.knowledge.vector.embeddings import EmbeddingService
from app.knowledge.retrieval.hybrid import HybridRetriever
from app.knowledge.service import KnowledgeService
from app.knowledge.index_builder import IndexBuilder
from app.parsers.python_ast import PythonAstExtractor


@pytest.mark.asyncio
async def test_networkx_graph_store():
    with tempfile.TemporaryDirectory() as tmpdir:
        snap_path = Path(tmpdir) / "snapshot.json"
        store = NetworkXGraphStore(snapshot_path=snap_path)
        await store.initialize()

        # 1. Add nodes
        repo_node = GraphNode(id="repo-1", label="Repository", properties={"name": "Repo1"})
        file_node = GraphNode(id="repo-1:main.py", label="File", properties={"path": "main.py", "repository_id": "repo-1"})
        func_node = GraphNode(id="repo-1:main.py:func:run", label="Function", properties={"name": "run", "repository_id": "repo-1"})
        test_node = GraphNode(id="repo-1:test_main.py:test_run", label="Test", properties={"name": "test_run", "repository_id": "repo-1"})

        await store.add_nodes_batch([repo_node, file_node, func_node, test_node])

        # 2. Add edges
        e1 = GraphEdge(source_id="repo-1", target_id="repo-1:main.py", relationship="CONTAINS")
        e2 = GraphEdge(source_id="repo-1:main.py", target_id="repo-1:main.py:func:run", relationship="DEFINES")
        e3 = GraphEdge(source_id="repo-1:test_main.py:test_run", target_id="repo-1:main.py:func:run", relationship="TESTS")
        await store.add_edges_batch([e1, e2, e3])

        # 3. Get node
        fetched = await store.get_node("repo-1:main.py")
        assert fetched is not None
        assert fetched.label == "File"
        assert fetched.properties["path"] == "main.py"

        # 4. Get neighbors
        out_neighbors = await store.get_neighbors("repo-1:main.py", direction="out")
        assert len(out_neighbors.nodes) == 1
        assert out_neighbors.nodes[0].id == "repo-1:main.py:func:run"
        assert len(out_neighbors.edges) == 1
        assert out_neighbors.edges[0].relationship == "DEFINES"

        in_neighbors = await store.get_neighbors("repo-1:main.py", direction="in")
        assert len(in_neighbors.nodes) == 1
        assert in_neighbors.nodes[0].id == "repo-1"

        both_neighbors = await store.get_neighbors("repo-1:main.py", direction="both")
        assert len(both_neighbors.nodes) == 2

        # 5. Query subgraph
        subgraph = await store.query_subgraph("repo-1", max_depth=2)
        assert len(subgraph.nodes) >= 3
        node_ids = {n.id for n in subgraph.nodes}
        assert "repo-1" in node_ids
        assert "repo-1:main.py" in node_ids
        assert "repo-1:main.py:func:run" in node_ids

        # 6. Find paths
        paths = await store.find_paths("repo-1", "repo-1:main.py:func:run", max_depth=3)
        assert len(paths) >= 1
        assert paths[0] == ["repo-1", "repo-1:main.py", "repo-1:main.py:func:run"]

        # 7. Statistics
        stats = await store.get_statistics()
        assert stats["total_nodes"] == 4
        assert stats["total_edges"] == 3
        assert stats["nodes_by_label"]["Repository"] == 1
        assert stats["edges_by_relationship"]["DEFINES"] == 1

        # 8. Snapshot persistence
        await store.save_snapshot()
        assert snap_path.exists()

        # Load snapshot in new store
        store2 = NetworkXGraphStore(snapshot_path=snap_path)
        await store2.initialize()
        fetched2 = await store2.get_node("repo-1:main.py:func:run")
        assert fetched2 is not None
        assert fetched2.properties["name"] == "run"

        # 9. Deletions
        del_count = await store.delete_nodes_by_property("Test", "name", "test_run")
        assert del_count == 1
        assert await store.get_node("repo-1:test_main.py:test_run") is None

        await store.delete_node("repo-1")
        assert await store.get_node("repo-1") is None

        await store.close()


@pytest.mark.asyncio
async def test_faiss_vector_store():
    with tempfile.TemporaryDirectory() as tmpdir:
        idx_path = Path(tmpdir) / "test_faiss"
        store = FAISSVectorStore(index_path=idx_path, dimension=4)

        # Create records with known unit vectors
        r1 = VectorRecord(
            id="rec-1",
            repository_id="repo-a",
            content="authentication login jwt token",
            content_type="source_code",
            metadata={"file_path": "auth.py", "symbol_name": "login"},
            embedding=[1.0, 0.0, 0.0, 0.0],
        )
        r2 = VectorRecord(
            id="rec-2",
            repository_id="repo-a",
            content="database sql connection pool",
            content_type="source_code",
            metadata={"file_path": "db.py", "symbol_name": "connect"},
            embedding=[0.0, 1.0, 0.0, 0.0],
        )
        r3 = VectorRecord(
            id="rec-3",
            repository_id="repo-b",
            content="login security middleware",
            content_type="documentation",
            metadata={"file_path": "docs.md"},
            embedding=[0.8, 0.2, 0.0, 0.0],
        )

        await store.add_records([r1, r2, r3])
        assert len(store.records) == 3

        # Search for vector closest to r1
        results = await store.search(query_embedding=[1.0, 0.0, 0.0, 0.0], top_k=2)
        assert len(results) == 2
        assert results[0].record.id == "rec-1"
        assert results[0].score >= 0.99

        # Filter by repository_id
        filtered_results = await store.search(
            query_embedding=[1.0, 0.0, 0.0, 0.0],
            top_k=5,
            filters={"repository_id": "repo-b"},
        )
        assert len(filtered_results) == 1
        assert filtered_results[0].record.id == "rec-3"

        # Filter by content_type
        doc_results = await store.search(
            query_embedding=[1.0, 0.0, 0.0, 0.0],
            top_k=5,
            filters={"content_type": "documentation"},
        )
        assert len(doc_results) == 1
        assert doc_results[0].record.content_type == "documentation"

        # Save and reload
        await store.save()
        store2 = FAISSVectorStore(index_path=idx_path, dimension=4)
        await store2.load()
        assert len(store2.records) == 3

        stats = store.get_statistics()
        assert stats["total_records"] == 3
        assert stats["dimension"] == 4
        assert stats["repositories_count"] == 2

        # Delete by repository
        deleted = await store.delete_by_repository("repo-a")
        assert deleted == 2
        assert len(store.records) == 1
        assert "rec-1" not in store.records
        assert "rec-3" in store.records


@pytest.mark.asyncio
async def test_embedding_service():
    # Test fallback initialization explicitly
    service = EmbeddingService(model_name="non_existent_dummy_model", dimension=384)
    assert service.is_fallback() is True
    assert service.get_dimension() == 384
    assert "fallback" in service.get_model_name().lower()

    # Embed text
    emb = await service.embed_text("def calculate_total(prices): return sum(prices)")
    assert len(emb) == 384
    # Verify L2 norm is approximately 1.0
    norm = math.sqrt(sum(x * x for x in emb))
    assert pytest.approx(norm, 0.01) == 1.0

    # Embed batch
    batch = await service.embed_batch(["text one", "text two", "text three"])
    assert len(batch) == 3
    assert len(batch[0]) == 384
    assert len(batch[1]) == 384

    # Empty text handling
    empty_emb = await service.embed_text("")
    assert len(empty_emb) == 384


@pytest.mark.asyncio
async def test_graph_builder():
    store = NetworkXGraphStore()
    await store.initialize()
    builder = GraphBuilder(store)

    class MockFile:
        def __init__(self, fid, path, file_type, language):
            self.id = fid
            self.path = path
            self.file_type = file_type
            self.language = language
            self.size_bytes = 100
            self.line_count = 10

    class MockSymbol:
        def __init__(self, sid, fid, name, qname, stype, lang, start, end, sig="", parent=None):
            self.stable_id = sid
            self.file_id = fid
            self.name = name
            self.qualified_name = qname
            self.symbol_type = stype
            self.language = lang
            self.start_line = start
            self.end_line = end
            self.signature = sig
            self.docstring = f"Doc for {name}"
            self.parent_symbol_name = parent

    files = [
        MockFile("f1", "src/calc.py", "source", "python"),
        MockFile("f2", "src/main.py", "source", "python"),
        MockFile("f3", "tests/test_calc.py", "test", "python"),
    ]

    symbols = [
        MockSymbol("sym:calc:cls", "f1", "Calculator", "Calculator", "class", "python", 1, 10, "class Calculator:"),
        MockSymbol("sym:calc:add", "f1", "add", "Calculator.add", "method", "python", 2, 5, "def add(a, b):", parent="Calculator"),
        MockSymbol("sym:main:imp", "f2", "calc", "src.calc", "import", "python", 1, 1, "import src.calc"),
        MockSymbol("sym:main:run", "f2", "run", "run", "function", "python", 3, 7, "def run():"),
        MockSymbol("sym:test:test_add", "f3", "test_add", "test_add", "function", "python", 2, 4, "def test_add():"),
    ]

    file_contents = {
        "src/calc.py": "class Calculator:\n    def add(a, b):\n        return a + b\n",
        "src/main.py": "import src.calc\ndef run():\n    return add(1, 2)\n",
        "tests/test_calc.py": "def test_add():\n    assert True\n",
    }

    res = await builder.build_graph_for_repository(
        repository_id="test-repo",
        repo_name="TestRepo",
        files=files,
        symbols=symbols,
        file_contents=file_contents,
    )
    assert res["nodes_added"] > 5
    assert res["edges_added"] > 5

    # Check CONTAINS, DEFINES edges
    neighbors = await store.get_neighbors("sym:calc:cls", direction="out")
    method_ids = {n.id for n in neighbors.nodes}
    assert "sym:calc:add" in method_ids

    # Check TESTS edge between test_calc.py and calc.py
    test_neighbors = await store.get_neighbors("test-repo:tests/test_calc.py", direction="out", relationship="TESTS")
    assert len(test_neighbors.nodes) >= 1
    assert test_neighbors.nodes[0].id == "test-repo:src/calc.py"

    # Check IMPORTS edge between main.py and calc.py
    imp_neighbors = await store.get_neighbors("test-repo:src/main.py", direction="out", relationship="IMPORTS")
    assert len(imp_neighbors.nodes) >= 1
    assert imp_neighbors.nodes[0].id == "test-repo:src/calc.py"


@pytest.mark.asyncio
async def test_hybrid_retriever():
    with tempfile.TemporaryDirectory() as tmpdir:
        # 1. Setup stores
        graph_store = NetworkXGraphStore()
        await graph_store.initialize()

        vector_store = FAISSVectorStore(index_path=Path(tmpdir) / "vstore", dimension=384)
        emb_service = EmbeddingService(model_name="fallback-test", dimension=384)

        # 2. Add nodes to graph
        repo_node = GraphNode(id="repo-1", label="Repository")
        file_node = GraphNode(id="repo-1:auth.py", label="File", properties={"path": "auth.py", "repository_id": "repo-1"})
        sym_node = GraphNode(
            id="repo-1:auth.py:func:login",
            label="Function",
            properties={
                "name": "login",
                "signature": "def login(user, pass):",
                "docstring": "Authenticates user with username and password.",
                "file_path": "auth.py",
                "start_line": 10,
                "end_line": 20,
                "repository_id": "repo-1",
            },
        )
        related_node = GraphNode(
            id="repo-1:auth.py:func:verify_token",
            label="Function",
            properties={
                "name": "verify_token",
                "signature": "def verify_token(token):",
                "file_path": "auth.py",
                "start_line": 25,
                "end_line": 35,
                "repository_id": "repo-1",
            },
        )
        await graph_store.add_nodes_batch([repo_node, file_node, sym_node, related_node])
        await graph_store.add_edge(GraphEdge(source_id=repo_node.id, target_id=file_node.id, relationship="CONTAINS"))
        await graph_store.add_edge(GraphEdge(source_id=file_node.id, target_id=sym_node.id, relationship="DEFINES"))
        await graph_store.add_edge(GraphEdge(source_id=sym_node.id, target_id=related_node.id, relationship="CALLS"))
        foreign_node = GraphNode(
            id="repo-2:private.py", label="File",
            properties={"path": "private.py", "name": "login", "repository_id": "repo-2",
                        "signature": "FOREIGN_PRIVATE_SOURCE"},
        )
        await graph_store.add_node(foreign_node)
        await graph_store.add_edge(GraphEdge(source_id=sym_node.id, target_id=foreign_node.id, relationship="CALLS"))
        scoped_graph = await graph_store.query_subgraph("repo-1", max_depth=10)
        assert foreign_node.id not in {node.id for node in scoped_graph.nodes}

        # 3. Add vector records
        login_text = "def login(user, pass): Authenticates user credentials and returns auth session"
        login_emb = await emb_service.embed_text(login_text)

        rec = VectorRecord(
            id=f"{sym_node.id}:chunk",
            repository_id="repo-1",
            content=login_text,
            content_type="source_code",
            metadata={
                "file_path": "auth.py",
                "symbol_name": "login",
                "start_line": 10,
                "end_line": 20,
                "stable_id": sym_node.id,
            },
            embedding=login_emb,
        )
        foreign_record = VectorRecord(
            id="repo-2:private.py:chunk", repository_id="repo-2",
            content="FOREIGN_PRIVATE_SOURCE", content_type="source_code",
            metadata={"file_path": "private.py", "stable_id": foreign_node.id},
            embedding=login_emb,
        )
        await vector_store.add_records([rec, foreign_record])

        # 4. Test Hybrid Retriever
        retriever = HybridRetriever(graph_store, vector_store, emb_service)

        # Vector only
        vec_res = await retriever.vector_only("how does user login work?", "repo-1", top_k=5)
        assert len(vec_res.evidence) >= 1
        assert vec_res.evidence[0].symbol == "login"
        assert vec_res.retrieval_mode == "vector_only"
        assert all(item.repository_id == "repo-1" for item in vec_res.evidence)
        assert all("FOREIGN_PRIVATE_SOURCE" not in item.content for item in vec_res.evidence)

        # Graph only
        g_res = await retriever.graph_only("login authentication", "repo-1", top_k=5)
        assert len(g_res.evidence) >= 1
        assert g_res.retrieval_mode == "graph_only"
        direct_foreign = await retriever.graph_only("login", "repo-1", node_id=foreign_node.id)
        assert direct_foreign.evidence == []
        direct_local = await retriever.graph_only("login", "repo-1", node_id=sym_node.id, top_k=10)
        assert all("FOREIGN_PRIVATE_SOURCE" not in item.content for item in direct_local.evidence)

        # Hybrid retrieval (combines vector hit + graph neighbor expansion)
        hybrid_res = await retriever.retrieve("how does user login work?", "repo-1", mode="hybrid", top_k=5)
        assert len(hybrid_res.evidence) >= 1
        assert hybrid_res.retrieval_mode == "hybrid"
        symbols_found = {e.symbol for e in hybrid_res.evidence}
        assert "login" in symbols_found
        assert all("FOREIGN_PRIVATE_SOURCE" not in item.content for item in hybrid_res.evidence)


@pytest.mark.asyncio
async def test_index_builder_and_pipeline(client):
    with tempfile.TemporaryDirectory() as tmpdir:
        root = Path(tmpdir)
        (root / "calculator.py").write_text(
            '"""Math utilities."""\n\nclass Calculator:\n    """Performs arithmetic."""\n    def add(self, a, b):\n        """Add numbers."""\n        return a + b\n',
            encoding="utf-8",
        )
        (root / "test_calculator.py").write_text(
            'from calculator import Calculator\n\ndef test_add():\n    assert Calculator().add(1, 2) == 3\n',
            encoding="utf-8",
        )
        (root / "README.md").write_text("# Calculator Project\n\nSimple math library.\n", encoding="utf-8")

        # 1. Register repo via API
        create_resp = await client.post(
            "/api/v1/repositories",
            json={"name": "calc-project", "source": "local", "path": str(root)},
        )
        assert create_resp.status_code == 201
        repo_id = create_resp.json()["id"]

        # 2. Trigger indexing
        idx_resp = await client.post(f"/api/v1/repositories/{repo_id}/index")
        assert idx_resp.status_code == 200

        # Wait a moment for background task or trigger IndexBuilder directly
        knowledge_svc = KnowledgeService()
        await knowledge_svc.initialize()

        # 3. Test ask endpoint
        ask_resp = await client.post(
            "/api/v1/analysis/ask",
            json={
                "repository_id": repo_id,
                "question": "Where is the add function implemented?",
                "retrieval_mode": "hybrid",
                "top_k": 5,
            },
        )
        assert ask_resp.status_code == 200
        ask_data = ask_resp.json()
        assert ask_data["repository_id"] == repo_id
        assert "answer" in ask_data
        assert "evidence" in ask_data
        analysis_id = ask_data["id"]

        # 4. Test get analysis endpoint
        get_resp = await client.get(f"/api/v1/analysis/{analysis_id}")
        assert get_resp.status_code == 200
        assert get_resp.json()["id"] == analysis_id

        # 5. Test architecture endpoint
        arch_resp = await client.get(f"/api/v1/repositories/{repo_id}/architecture")
        assert arch_resp.status_code == 200
        arch_data = arch_resp.json()
        assert arch_data["repository_id"] == repo_id
        assert "nodes" in arch_data
        assert "edges" in arch_data
        assert "statistics" in arch_data
        assert "node_counts_by_type" in arch_data["statistics"]
        assert "edge_counts_by_type" in arch_data["statistics"]


@pytest.mark.asyncio
async def test_analysis_endpoints_error_handling(client):
    # Nonexistent repository for ask
    resp = await client.post(
        "/api/v1/analysis/ask",
        json={"repository_id": "nonexistent-id", "question": "test query"},
    )
    assert resp.status_code == 404

    # Nonexistent analysis id
    resp2 = await client.get("/api/v1/analysis/nonexistent-analysis-id")
    assert resp2.status_code == 404

    # Nonexistent repository for architecture
    resp3 = await client.get("/api/v1/repositories/nonexistent-repo-id/architecture")
    assert resp3.status_code == 404


@pytest.mark.asyncio
async def test_retriever_degraded_modes():
    # 1. Vector store fails -> fallback to graph
    graph_store = NetworkXGraphStore()
    await graph_store.initialize()
    node = GraphNode(id="repo-x:file.py", label="File", properties={"name": "file.py", "repository_id": "repo-x"})
    await graph_store.add_node(node)

    class FailingVectorStore(FAISSVectorStore):
        async def search(self, *args, **kwargs):
            raise RuntimeError("FAISS index corrupted or unavailable")

    vector_store = FailingVectorStore(index_path="nonexistent", dimension=384)
    emb_service = EmbeddingService(model_name="fallback-test", dimension=384)
    retriever = HybridRetriever(graph_store, vector_store, emb_service)

    res = await retriever.retrieve("find file", "repo-x", mode="hybrid")
    assert res.degraded is True
    assert "Vector search failed" in (res.degradation_reason or "")
    assert res.retrieval_mode == "hybrid"

    # 2. Graph store fails -> returns vector results
    good_vstore = FAISSVectorStore(index_path="nonexistent", dimension=384)
    rec = VectorRecord(
        id="rec-1",
        repository_id="repo-y",
        content="data processing pipeline",
        content_type="source_code",
        metadata={"file_path": "pipe.py"},
        embedding=[0.1] * 384,
    )
    await good_vstore.add_records([rec])

    class FailingGraphStore(NetworkXGraphStore):
        async def get_neighbors(self, *args, **kwargs):
            raise RuntimeError("Graph connection dropped")

    failing_graph = FailingGraphStore()
    await failing_graph.add_node(GraphNode(
        id="repo-y:pipe.py", label="File",
        properties={"path": "pipe.py", "repository_id": "repo-y"},
    ))
    retriever2 = HybridRetriever(failing_graph, good_vstore, emb_service)
    res2 = await retriever2.retrieve("data pipeline", "repo-y", mode="hybrid")
    assert res2.degraded is True
    assert "Graph expansion failed" in (res2.degradation_reason or "")
    assert len(res2.evidence) >= 1


@pytest.mark.asyncio
async def test_knowledge_service_status():
    svc = KnowledgeService()
    await svc.initialize()
    status = await svc.get_status()
    assert status["status"] == "ready"
    assert "graph" in status
    assert "vector" in status
    assert "embeddings" in status
    assert status["graph"]["backend"] in ("networkx", "neo4j")
    assert status["vector"]["dimension"] == 384
    await svc.close()

