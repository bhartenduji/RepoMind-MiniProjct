from fastapi import APIRouter, HTTPException, Depends
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select
from app.db.engine import get_session
from app.db.models import FileModel, SymbolModel
from app.models.registry import get_model_registry
from app.models.llm import explain
from app.core.analysis_provenance import analysis_provenance
from app.schemas.intelligence import AnalysisProvenance
from app.db.models import RepositoryModel
from app.schemas.intelligence import (
    PatchAnalysisRequest,
    PatchAnalysisResponse,
    BugAnalysisRequest,
    BugAnalysisResponse,
    BugCandidateSchema,
    ImpactAnalysisRequest,
    ImpactAnalysisResponse,
    ArchitectureAnalysisRequest,
    ArchitectureAnalysisResponse,
    RiskAnalysisRequest,
    RiskAnalysisResponse,
)

router = APIRouter(prefix="/intelligence", tags=["intelligence"])


@router.post("/patch", response_model=PatchAnalysisResponse)
async def analyze_patch(request: PatchAnalysisRequest):
    registry = get_model_registry()
    res = await registry.invoke("patch_intelligence", diff_text=request.diff_text)
    if res.status == "error":
        raise HTTPException(status_code=500, detail={"error": "PatchAnalysisError", "errors": res.errors})

    result_data = res.result
    features = result_data.get("features", {})
    file_paths = features.get("file_paths", []) if isinstance(features, dict) else []
    return PatchAnalysisResponse(
        model_name=res.model_name,
        model_version=res.model_version,
        status=res.status,
        confidence=res.confidence,
        prediction=result_data.get("prediction", "unknown"),
        is_heuristic=result_data.get("is_heuristic", True),
        method=result_data.get("method", "heuristic"),
        probabilities=result_data.get("probabilities"),
        evaluation=result_data.get("evaluation"),
        features=features,
        evidence=res.evidence,
        warnings=res.warnings,
        provenance=AnalysisProvenance(
            engine=res.model_name, engine_version=res.model_version,
            source_scope="submitted_diff", source_locations=file_paths if isinstance(file_paths, list) else [],
        ),
    )


@router.post("/bug-analysis", response_model=BugAnalysisResponse)
async def analyze_bug(request: BugAnalysisRequest):
    registry = get_model_registry()
    res = await registry.invoke(
        "bug_analysis",
        code_snippet=request.code_snippet,
        function_context=request.function_context,
        error_message=request.error_message,
        test_failures=request.test_failures,
    )
    if res.status == "error":
        raise HTTPException(status_code=500, detail={"error": "BugAnalysisError", "errors": res.errors})

    result_data = res.result
    candidates = [
        BugCandidateSchema(
            location=c.get("location", ""),
            description=c.get("description", ""),
            severity=c.get("severity", "medium"),
            confidence=c.get("confidence", 0.5),
            evidence=c.get("evidence", []),
            is_hypothesis=c.get("is_hypothesis", True),
            rule_id=c.get("rule_id", ""),
        )
        for c in result_data.get("candidates", [])
    ]

    llm_explanation = await explain(
        request.use_llm,
        "Offer up to three defensive debugging hypotheses. Explain the evidence and a safe verification step "
        "for each. Treat suspected causes as unverified. Focus on fixing code behavior.",
        {
            "source_excerpt": request.code_snippet, "function": request.function_context,
            "traceback": request.error_message, "test_failures": (request.test_failures or [])[:3],
            "local_findings": [candidate.model_dump(include={"location", "description", "rule_id"})
                               for candidate in candidates[:5]],
        },
    )
    return BugAnalysisResponse(
        model_name=res.model_name,
        model_version=res.model_version,
        status=res.status,
        confidence=res.confidence,
        candidates=candidates,
        recommended_verification=result_data.get("recommended_verification", []),
        llm_explanation=llm_explanation,
        evidence=res.evidence,
        provenance=AnalysisProvenance(
            engine=res.model_name, engine_version=res.model_version,
            source_scope="user_supplied_snippet",
        ),
    )


@router.post("/impact", response_model=ImpactAnalysisResponse)
async def analyze_impact(request: ImpactAnalysisRequest, session: AsyncSession = Depends(get_session)):
    graph = None
    try:
        from app.knowledge.service import get_knowledge_service
        import networkx as nx
        store = await get_knowledge_service().get_graph_store()
        subgraph = await store.query_subgraph(request.repository_id, max_depth=10)
        if subgraph and subgraph.edges:
            graph = nx.MultiDiGraph()
            for node in subgraph.nodes:
                graph.add_node(node.id, label=node.label, **node.properties)
            for edge in subgraph.edges:
                graph.add_edge(edge.source_id, edge.target_id, relationship=edge.relationship)
    except Exception:
        graph = None
    # Resolve current Python imports from the checkout so file edits do not
    # require a full reindex to update the import blast radius.
    from app.db.models import RepositoryModel
    from pathlib import Path
    from app.knowledge.graph.import_resolution import resolve_python_imports
    repo = await session.get(RepositoryModel, request.repository_id)
    if repo and repo.path:
        import networkx as nx
        root = Path(repo.path).resolve()
        indexed = (await session.execute(select(FileModel).where(FileModel.repository_id == request.repository_id))).scalars().all()
        contents = {}
        budget = 10_000_000
        for record in indexed:
            path = (root / record.path).resolve()
            if not path.is_relative_to(root) or not path.is_file() or path.suffix != ".py": continue
            size = path.stat().st_size
            if size > 1_000_000 or size > budget: continue
            contents[record.path.replace("\\", "/")] = path.read_text(encoding="utf-8", errors="replace")
            budget -= size
        if contents:
            if graph is None: graph = nx.MultiDiGraph()
            ids = {str(data.get("path")): node for node, data in graph.nodes(data=True) if data.get("path")}
            for path in contents:
                if path not in ids:
                    ids[path] = request.repository_id + ":" + path
                    graph.add_node(ids[path], path=path, label="Test" if Path(path).name.startswith("test_") else "File")
            for source, target, key, data in list(graph.edges(keys=True, data=True)):
                if data.get("relationship") == "IMPORTS" and source in {ids[p] for p in contents}:
                    graph.remove_edge(source, target, key)
            for source, target in resolve_python_imports(contents):
                graph.add_edge(ids[source], ids[target], relationship="IMPORTS")
    registry = get_model_registry()
    res = await registry.invoke(
        "impact_prediction",
        diff_text=request.diff_text,
        repository_id=request.repository_id,
        graph=graph,
    )
    if res.status == "error":
        raise HTTPException(status_code=500, detail={"error": "ImpactAnalysisError", "errors": res.errors})

    result_data = res.result
    return ImpactAnalysisResponse(
        model_name=res.model_name,
        model_version=res.model_version,
        status=res.status,
        confidence=res.confidence,
        changed_files=result_data.get("changed_files", []),
        affected_files=result_data.get("affected_files", []),
        affected_tests=result_data.get("affected_tests", []),
        impact_summary=result_data.get("impact_summary", ""),
        signals_used=result_data.get("signals_used", []),
        provenance=await analysis_provenance(
            session, engine=res.model_name, engine_version=res.model_version,
            source_scope="repository_snapshot" if repo else "submitted_diff",
            repository_id=request.repository_id if repo else None,
            source_locations=[str(item.get("path")) for item in result_data.get("changed_files", [])
                              if isinstance(item, dict) and item.get("path")],
        ),
    )


@router.post("/architecture", response_model=ArchitectureAnalysisResponse)
async def analyze_architecture(
    request: ArchitectureAnalysisRequest,
    session: AsyncSession = Depends(get_session),
):
    repo_files = []
    repo_symbols = []
    try:
        files_res = await session.execute(
            select(FileModel).where(FileModel.repository_id == request.repository_id)
        )
        files = files_res.scalars().all()
        repo_files = [
            {
                "path": f.path,
                "language": f.language,
                "file_type": f.file_type,
                "line_count": f.line_count or 0,
            }
            for f in files
        ]

        symbols_res = await session.execute(
            select(SymbolModel).where(SymbolModel.repository_id == request.repository_id)
        )
        symbols = symbols_res.scalars().all()
        repo_symbols = [
            {
                "name": s.name,
                "symbol_type": s.symbol_type,
                "language": s.language,
                "signature": s.signature,
                "qualified_name": s.qualified_name or "",
            }
            for s in symbols
        ]
    except Exception:
        pass

    graph_for_analysis = None
    try:
        from app.knowledge.service import get_knowledge_service
        import networkx as nx
        knowledge_svc = get_knowledge_service()
        store = await knowledge_svc.get_graph_store()
        subgraph = await store.query_subgraph(request.repository_id, max_depth=3)

        if subgraph and hasattr(subgraph, "edges") and subgraph.edges:
            G = nx.DiGraph()
            for e in subgraph.edges:
                if getattr(e, "relationship", "") in ("IMPORTS", "DEPENDS_ON", "CALLS"):
                    G.add_edge(e.source_id, e.target_id, relation=e.relationship)
            if len(G.nodes) > 0:
                graph_for_analysis = G
    except Exception:
        pass

    registry = get_model_registry()
    res = await registry.invoke(
        "architecture_intelligence",
        repository_id=request.repository_id,
        graph=graph_for_analysis,
        repo_files=repo_files if repo_files else None,
        repo_symbols=repo_symbols if repo_symbols else None,
    )
    if res.status == "error":
        raise HTTPException(status_code=500, detail={"error": "ArchitectureAnalysisError", "errors": res.errors})

    result_data = res.result
    repo = await session.get(RepositoryModel, request.repository_id)
    return ArchitectureAnalysisResponse(
        model_name=res.model_name,
        model_version=res.model_version,
        status=res.status,
        confidence=res.confidence,
        modules=result_data.get("modules", []),
        circular_dependencies=result_data.get("circular_dependencies", []),
        hotspots=result_data.get("hotspots", []),
        isolated_modules=result_data.get("isolated_modules", []),
        layer_violations=result_data.get("layer_violations", []),
        structural_concerns=result_data.get("structural_concerns", []),
        levels=result_data.get("levels", []),
        recommendations=result_data.get("recommendations", []),
        overall_health_score=result_data.get("overall_health_score"),
        provenance=await analysis_provenance(
            session, engine=res.model_name, engine_version=res.model_version,
            source_scope="repository_snapshot" if repo else "repository_unavailable",
            repository_id=request.repository_id if repo else None,
            source_locations=[str(item.get("path")) for item in result_data.get("hotspots", [])
                              if isinstance(item, dict) and item.get("path")],
        ),
    )


@router.post("/risk", response_model=RiskAnalysisResponse)
async def analyze_risk(request: RiskAnalysisRequest, session: AsyncSession = Depends(get_session)):
    dependency_centrality = request.dependency_centrality
    churn_score = request.churn_score
    complexity_score = request.complexity_score
    bug_history_score = request.bug_history_score
    repo_path = None
    repo = None
    risk_source_paths: list[str] = []
    if request.repository_id:
        from app.db.models import RepositoryModel
        repo = await session.get(RepositoryModel, request.repository_id)
        if repo and repo.path:
            repo_path = repo.path
    if request.diff_text and repo_path:
        from pathlib import Path
        import subprocess
        from app.models.patch_intelligence.feature_extractor import PatchFeatureExtractor
        features = PatchFeatureExtractor().extract_from_diff(request.diff_text)
        risk_source_paths = features.file_paths
        # Estimate branch complexity from added Python lines and historical churn
        # from commits touching the same paths. Each git call uses argv, not a shell.
        added_lines = [line[1:] for line in request.diff_text.splitlines() if line.startswith("+") and not line.startswith("+++")]
        branch_count = sum(1 for line in added_lines if any(token in line for token in ("if ", "elif ", "for ", "while ", "except ", "case ")))
        complexity_score = max(complexity_score, min(branch_count / 10.0, 1.0))
        churn_counts, bug_commits = [], 0
        for path in features.file_paths[:20]:
            try:
                history = subprocess.run(
                    ["git", "-C", str(Path(repo_path)), "log", "-n", "30", "--format=%s", "--", path],
                    capture_output=True, text=True, timeout=4, check=False,
                )
                messages = [line for line in history.stdout.splitlines() if line.strip()]
                churn_counts.append(len(messages))
                bug_commits += sum(any(word in msg.lower() for word in ("bug", "fix", "issue", "crash", "error")) for msg in messages)
            except (OSError, subprocess.SubprocessError):
                continue
        if churn_counts:
            churn_score = max(churn_score, min(sum(churn_counts) / max(len(churn_counts), 1) / 20.0, 1.0))
            bug_history_score = max(bug_history_score, min(bug_commits / max(len(churn_counts) * 10.0, 1.0), 1.0))
    if request.diff_text and request.repository_id:
        try:
            from app.knowledge.service import get_knowledge_service
            from app.models.patch_intelligence.feature_extractor import PatchFeatureExtractor
            store = await get_knowledge_service().get_graph_store()
            graph_data = await store.query_subgraph(request.repository_id, max_depth=10)
            node_by_path = {
                str(node.properties.get("path", "")).replace("\\", "/"): node.id
                for node in graph_data.nodes if node.properties.get("path")
            }
            incoming: dict[str, set[str]] = {}
            for edge in graph_data.edges:
                if edge.relationship in ("IMPORTS", "CALLS", "DEPENDS_ON"):
                    incoming.setdefault(edge.target_id, set()).add(edge.source_id)
            changed = PatchFeatureExtractor().extract_from_diff(request.diff_text).file_paths
            degrees = [len(incoming.get(node_by_path[path], set())) for path in changed if path in node_by_path]
            if degrees:
                dependency_centrality = max(dependency_centrality, min(sum(degrees) / (len(degrees) * 10.0), 1.0))
        except Exception:
            pass
    registry = get_model_registry()
    res = await registry.invoke(
        "engineering_risk",
        diff_text=request.diff_text,
        dependency_centrality=dependency_centrality,
        churn_score=churn_score,
        complexity_score=complexity_score,
        bug_history_score=bug_history_score,
    )
    if res.status == "error":
        raise HTTPException(status_code=500, detail={"error": "RiskAnalysisError", "errors": res.errors})

    result_data = res.result
    signals = result_data.get("signals", {})
    llm_explanation = await explain(
        request.use_llm,
        "Explain which computed signals drive the recorded score and suggest practical pre-merge checks. "
        "If a security floor raised the score, mention it without discussing exploit methods. "
        "Do not substitute a different score, category, or probability.",
        {
            "category": result_data.get("category"),
            "score": result_data.get("score"),
            "signals": {
                name: {key: signal.get(key) for key in ("normalized_value", "weight")}
                for name, signal in signals.items()
            },
            "weighted_score": next((item["weighted_score_before_security_floor"] for item in res.evidence
                                    if "weighted_score_before_security_floor" in item), None),
        },
    )
    return RiskAnalysisResponse(
        model_name=res.model_name,
        model_version=res.model_version,
        status=res.status,
        confidence=res.confidence,
        score=result_data.get("score", 0.0),
        category=result_data.get("category", "LOW"),
        signals=signals,
        llm_explanation=llm_explanation,
        is_heuristic=result_data.get("is_heuristic", True),
        limitations=result_data.get("limitations", []),
        evidence=res.evidence,
        provenance=await analysis_provenance(
            session, engine=res.model_name, engine_version=res.model_version,
            source_scope=("repository_snapshot_and_submitted_diff" if repo else
                          "submitted_diff" if request.diff_text else "user_supplied_signals"),
            repository_id=repo.id if repo else None,
            source_locations=risk_source_paths,
        ),
    )
