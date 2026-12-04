# RepoMind — Implementation Roadmap

**Date:** 2026-10-19  
**Status:** Active

---

## Implementation Order

### Milestone 1 — Project Scaffolding & Foundations ✅ (target)
- [x] Audit workspace (empty — greenfield)
- [ ] Initialize Git repository
- [ ] Create project structure
- [ ] Set up Python backend with `pyproject.toml`
- [ ] Set up FastAPI application skeleton
- [ ] Configure logging, settings, and `.env.example`
- [ ] Set up database (SQLAlchemy + Alembic with SQLite fallback)
- [ ] Create core Pydantic schemas
- [ ] Add health/capabilities endpoints
- [ ] Write initial tests
- **Acceptance:** Backend starts, health endpoint responds, tests pass

### Milestone 2 — Repository Registration & Management
- [ ] Repository registration API (local paths, Git URLs)
- [ ] Repository CRUD endpoints
- [ ] Job tracking for async operations
- [ ] Repository status and metadata
- [ ] Database migrations for repository entities
- [ ] Unit tests for repository management
- **Acceptance:** Repositories can be registered and queried

### Milestone 3 — Repository Ingestion & Parsing
- [ ] File discovery with classification
- [ ] `.gitignore` and exclusion rule support
- [ ] File normalization (hashing, language detection, metadata)
- [ ] Tree-sitter parser registry (Python, Java, JS, TS)
- [ ] Symbol extraction (functions, classes, imports, calls)
- [ ] Python AST complementary analysis
- [ ] Incremental indexing (diff-based)
- [ ] Secret scanning and quarantine
- [ ] Repository summary generation
- [ ] Integration tests for full ingestion
- **Acceptance:** Sample repository is indexed with reproducible metadata

### Milestone 4 — Knowledge Layer (Graph + Vector)
- [ ] Neo4j integration with documented schema (+ in-memory fallback)
- [ ] Knowledge graph construction from parsed data
- [ ] FAISS vector index with metadata mapping
- [ ] Embedding pipeline (configurable model)
- [ ] Vector-only retrieval
- [ ] Graph-only retrieval
- [ ] Hybrid Graph RAG retrieval with provenance
- [ ] Retrieval evaluation interface
- [ ] Tests for all retrieval modes
- **Acceptance:** Repository questions retrieve actual code evidence

### Milestone 5 — Model Intelligence
- [ ] Unified model registry
- [ ] Model 1: Patch Intelligence (architecture + training pipeline)
- [ ] Model 2: Code Intelligence (deterministic + LLM-backed)
- [ ] Model 3: Bug Analysis (evidence-based hypothesis generation)
- [ ] Model 4: Change Impact Prediction (graph-based baseline)
- [ ] Model 5: Architecture Intelligence (deterministic graph analysis)
- [ ] Model 6: Retrieval & Embedding Intelligence
- [ ] Model 7: Engineering Risk (explainable heuristic baseline)
- [ ] Model capability status reporting
- [ ] Tests for each model's interface
- **Acceptance:** Available models produce real outputs; unavailable ones are clearly identified

### Milestone 6 — Multi-Agent Orchestration
- [ ] Agent A: Repository Explorer
- [ ] Agent B: Architecture Analyst
- [ ] Agent C: Bug Analyst
- [ ] Agent D: Test Generator
- [ ] Agent E: Code Reviewer
- [ ] Agent F: Documentation Agent
- [ ] Agent G: Change Planner
- [ ] Orchestrator/Planner workflow controller
- [ ] Workflow state persistence
- [ ] Reliability controls (timeouts, retries, cancellation)
- [ ] Structured agent contracts (input/output schemas)
- [ ] Integration tests for agent workflows
- **Acceptance:** An engineering request follows an observable, bounded workflow

### Milestone 7 — Verification & Change Proposals
- [ ] Docker-backed sandboxed execution service
- [ ] Test execution in isolated containers
- [ ] Repair loop (generate → execute → diagnose → revise)
- [ ] Change proposal workflow
- [ ] Human approval gates
- [ ] Security controls for sandbox
- [ ] Tests for verification pipeline
- **Acceptance:** Generated changes can be verified and presented for review

### Milestone 8 — Frontend Dashboard
- [ ] React + TypeScript + Vite + Tailwind setup
- [ ] Page 1: Overview Dashboard
- [ ] Page 2: Repository Explorer
- [ ] Page 3: Architecture Explorer (graph visualization)
- [ ] Page 4: AI Engineering Workspace
- [ ] Page 5: Patch Intelligence
- [ ] Page 6: Bug Investigation
- [ ] Page 7: Code Review
- [ ] Page 8: Test Generation & Verification
- [ ] Page 9: Change Impact & Risk
- [ ] Page 10: Reports & Analytics
- [ ] Page 11: Settings & System Health
- [ ] Light/dark theme support
- [ ] All pages connected to real API endpoints
- **Acceptance:** Core workflows work through browser with real data

### Milestone 9 — Security & Evaluation
- [ ] Authentication/authorization framework
- [ ] Audit logging
- [ ] Path traversal prevention tests
- [ ] Secret redaction tests
- [ ] End-to-end acceptance tests (Scenarios A–I)
- [ ] Benchmark and evaluation scripts
- **Acceptance:** Documented test results support completion claims

### Milestone 10 — Packaging & Documentation
- [ ] Docker Compose for all services
- [ ] Final `.env.example`
- [ ] Setup instructions in README
- [ ] API documentation
- [ ] Architecture documentation
- [ ] Known limitations
- **Acceptance:** Another developer can run the system from clean environment

---

## Priority: Vertical Slice

The first end-to-end vertical slice will demonstrate:
1. Register a local repository
2. Ingest and parse its code
3. Build knowledge index
4. Answer a question with real evidence
5. Classify a patch with real model output

This delivers tangible value as early as possible.
