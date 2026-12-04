# RepoMind — Known Gaps

**Date:** 2026-10-19  
**Status:** Active — updated during implementation

---

## Infrastructure Dependencies

| Dependency | Required For | Status | Fallback |
|---|---|---|---|
| PostgreSQL | Production persistence | Not verified | SQLite (auto-fallback) |
| Neo4j | Knowledge graph | Not verified | NetworkX in-memory graph |
| Docker | Sandboxed execution | Not verified | Report as blocked |
| GPU | Model training | Not verified | CPU inference (slower) |
| Git CLI | Repository ingestion | Not verified | GitPython library |
| Node.js/npm | Frontend build | Not verified | None (required) |

## Model Gaps

| Model | Status | Gap |
|---|---|---|
| Patch Intelligence | To be built | No pre-existing checkpoint; will build architecture + training pipeline |
| Code Intelligence | To be built | Requires configurable LLM; deterministic utilities first |
| Bug Analysis | To be built | Heuristic baseline; LLM-enhanced when available |
| Change Impact | To be built | Graph-based baseline; ML model when training data exists |
| Architecture Intelligence | To be built | Deterministic graph algorithms first |
| Retrieval/Embedding | To be built | Configurable embedding model required |
| Engineering Risk | To be built | Heuristic scoring baseline |

## External Service Gaps

| Service | Status | Impact |
|---|---|---|
| GitHub API | No credentials configured | GitHub integration disabled; local repos only |
| External LLM API | No API keys configured | Code Intelligence, Bug Analysis limited to deterministic mode |
| Container Registry | Not configured | Custom sandbox images not available |

## Dataset Gaps

| Dataset | Status | Impact |
|---|---|---|
| Patch classification training data | Not available | Cannot train Patch Intelligence classifier |
| Code understanding benchmarks | Not available | Cannot evaluate Code Intelligence |
| Bug analysis ground truth | Not available | Cannot evaluate Bug Analysis |
| Impact prediction labels | Not available | Cannot train ML impact predictor |

## Known Limitations

1. **No pre-trained models exist** — The workspace was empty. All model training pipelines will be built but models cannot be trained without appropriate datasets.
2. **LLM-dependent features** require API keys or local model setup to function beyond deterministic baselines.
3. **Neo4j graph** requires a running Neo4j instance; falls back to in-memory NetworkX (no persistence across restarts).
4. **Docker sandbox** requires Docker daemon; verification is blocked without it.
5. **GitHub integration** requires configured OAuth/PAT tokens.

## Security Gaps

- [ ] Authentication system not yet implemented
- [ ] Rate limiting not yet implemented
- [ ] CORS configuration needs environment-specific tuning
- [ ] Container security policies need Docker availability to test
