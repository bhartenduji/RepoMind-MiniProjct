"""Structural scores must reflect observed graph evidence."""

import networkx as nx

from app.models.architecture.analyzer import ArchitectureAnalyzer


def test_unindexed_graph_has_no_score():
    result = ArchitectureAnalyzer().analyze(
        graph_override=nx.DiGraph(), repo_files=[], repo_symbols=[],
    )
    assert result.result["overall_health_score"] is None
    assert result.confidence is None


def test_cycle_penalties_are_not_hidden_by_score_floor():
    graph = nx.DiGraph()
    for index in range(10):
        graph.add_edge(f"module{index}", f"module{index}")
    result = ArchitectureAnalyzer().analyze(
        graph_override=graph, repo_files=[], repo_symbols=[],
    )
    assert len(result.result["circular_dependencies"]) == 10
    assert result.result["overall_health_score"] == 0
