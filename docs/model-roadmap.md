# RepoMind model roadmap

The supplied implementation plans describe a repository intelligence system with reproducible datasets, revision-aware evidence, and a separate evaluation for each task. The Settings readiness check shows whether a capability can run. Product quality requires the release checks below.

## Data Foundry preparation

`dataset/data_foundry.py` provides a deterministic preparation and provenance audit for patch records. It requires a repository identity, commit hash, timezone-aware commit timestamp, patch, and binary label on every record; missing repository provenance is a hard error. It creates independent repository-disjoint and temporal commit-ordered split views, excludes exact normalized patch groups with conflicting labels, detects near-duplicate patch components with token-trigram MinHash candidate bands and exact Jaccard similarity of at least 0.7, and writes a source checksum and scope limitations in `manifest.json`.

Run it with `python dataset/data_foundry.py --input data/processed/change_classifier_dataset.json --output data/processed/patch_foundry_v1`. The tool prepares data only: it does not train, promote, load, or integrate a model. A production Gold dataset is not yet available because the current source data has not been verified to carry repository identities, and the generated splits have not been audited against real source records. Do not publish evaluation scores until that audit and human label review are complete.

| Area | Current baseline | Next release check |
| --- | --- | --- |
| Data Foundry and Patch Intelligence | Git patch ingestion, filtering, and a trained patch classifier | Produce a versioned Gold dataset with commit and repository identities, near-duplicate checks, and repository-disjoint and temporal splits. Compare patch precision, recall, and F1 on those splits. |
| Knowledge Graph | Neo4j stores indexed files, symbols, and dependencies | Retain revision and parser provenance, track unresolved references, and verify integrity against known repositories. Query historical code at the relevant revision. |
| Code Intelligence | Python AST facts, retrieval-backed explanations, and optional cloud assistance | Evaluate Python function classification and summary faithfulness on unseen repositories, with human-reviewed examples and failure cases. |
| Bug Intelligence | Static diagnostic candidates and optional cloud hypotheses | Build a timestamped history of defect events with reviewed labels. Compare component ranking against a historical frequency baseline on a temporal split. |
| Change Impact | Graph traversal for affected files and tests | Build historical change events. Measure candidate coverage and Recall@K separately and compare graph distance, co-change, and any learned ranker. |
| Architecture Intelligence | Repository topology and structural findings | Define a module projection, compare revision snapshots, and validate cycles and coupling against fixtures and reviewed architecture. |
| Embedding Retrieval | Graph retrieval and local vector search | Record encoder and index versions. Compare lexical, vector, and hybrid results on a reviewed query set using Recall@K and MRR. |
| Engineering Risk | Weighted engineering signals and optional explanation | Define a single adverse outcome, build a temporal dataset with features available at review time, and evaluate ranking and calibration before reporting probabilities. |

Data Foundry and graph provenance are prerequisites for defensible historical labels. Keep local findings, measured results, and optional cloud explanations visible as distinct sources. Use task-specific metrics and publish known failure cases.
