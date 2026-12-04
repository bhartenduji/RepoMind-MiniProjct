# RepoMind — Architecture

**Date:** 2026-10-19  
**Version:** 0.1.0

---

## System Overview

RepoMind is a repository-level autonomous software engineering intelligence platform. It treats a software repository as a living engineering system, providing multi-agent AI-powered analysis, code understanding, and change management.

```
┌─────────────────────────────────────────────────────────────────┐
│                    Layer F — Product & Reporting                 │
│  Dashboard · API · Reports · Approval Workflows · History       │
├─────────────────────────────────────────────────────────────────┤
│                 Layer E — Multi-Agent Orchestration              │
│  Planner · 7 Agents · Workflow State · Verification · Retries   │
├─────────────────────────────────────────────────────────────────┤
│                   Layer D — Model Intelligence                   │
│  Patch · Code · Bug · Impact · Architecture · Embed · Risk      │
├─────────────────────────────────────────────────────────────────┤
│                    Layer C — Knowledge Layer                     │
│  Neo4j Graph · FAISS Vector · Hybrid RAG · Provenance           │
├─────────────────────────────────────────────────────────────────┤
│                Layer B — Structural Understanding                │
│  Tree-sitter · Python AST · Symbols · Imports · Dependencies    │
├─────────────────────────────────────────────────────────────────┤
│               Layer A — Acquisition & Data Foundry               │
│  Repository Reg · Ingestion · Normalization · Incremental Idx   │
└─────────────────────────────────────────────────────────────────┘
```

## Technology Stack

### Backend
- **Language:** Python 3.11+
- **Framework:** FastAPI with Pydantic v2
- **Database:** PostgreSQL (primary) / SQLite (local dev fallback)
- **ORM:** SQLAlchemy 2.0 with Alembic migrations
- **Task Queue:** Background tasks with job tracking

### Repository Intelligence
- **VCS:** GitPython / Git CLI
- **Parsing:** Tree-sitter (Python, Java, JS, TS) + Python AST
- **Analysis:** Custom symbol extraction, import resolution, dependency analysis

### Knowledge Layer
- **Graph DB:** Neo4j (with in-memory NetworkX fallback)
- **Vector Store:** FAISS with configurable embeddings
- **Retrieval:** Hybrid Graph RAG with provenance tracking

### Machine Learning
- **Framework:** PyTorch + scikit-learn
- **Models:** 7 specialized capabilities (see Model Registry)
- **Inference:** Local model inference, optional external LLM providers

### Frontend
- **Framework:** React 18 + TypeScript
- **Build:** Vite
- **Styling:** Tailwind CSS
- **Charts:** Recharts
- **Graph Viz:** React Flow / D3

### Infrastructure
- **Containers:** Docker + Docker Compose
- **Testing:** Pytest + Vitest
- **Linting:** Ruff (Python), ESLint (TS)

## Directory Structure

```
c:\REPOMIND\
├── backend/
│   ├── app/
│   │   ├── main.py                 # FastAPI application entry
│   │   ├── api/v1/                 # Versioned API routes
│   │   ├── core/                   # Config, logging, security
│   │   ├── schemas/                # Pydantic models
│   │   ├── db/                     # SQLAlchemy models, migrations
│   │   ├── ingestion/              # File discovery, normalization
│   │   ├── parsers/                # Tree-sitter, Python AST
│   │   ├── knowledge/              # Graph, vector, retrieval
│   │   ├── models/                 # 7 intelligence capabilities
│   │   ├── agents/                 # 7 specialized agents
│   │   ├── orchestration/          # Workflow engine
│   │   ├── sandbox/                # Docker execution service
│   │   ├── reviews/                # Code review, proposals
│   │   ├── reports/                # Analytics, reports
│   │   └── services/               # Business logic services
│   ├── tests/                      # Pytest test suite
│   ├── alembic/                    # Database migrations
│   └── pyproject.toml              # Python dependencies
├── frontend/
│   ├── src/
│   │   ├── pages/                  # 11 dashboard pages
│   │   ├── components/             # Shared UI components
│   │   ├── services/               # API client
│   │   ├── hooks/                  # React hooks
│   │   └── types/                  # TypeScript types
│   ├── package.json
│   └── vite.config.ts
├── training/                       # Model training pipelines
├── datasets/                       # Dataset manifests
├── artifacts/                      # Model checkpoints, indexes
├── scripts/                        # Utility scripts
├── docs/                           # Documentation
├── docker-compose.yml
├── .env.example
└── README.md
```

## Data Flow

### Repository Ingestion
```
Register → Clone/Link → Discover Files → Classify → Normalize
    → Parse (Tree-sitter/AST) → Extract Symbols → Build Graph
    → Generate Embeddings → Index Vectors → Store Metadata
```

### Analysis Request
```
User Request → Planner → Select Agents → Retrieve Evidence
    → Graph Traversal + Vector Search → Merge & Rank
    → Agent Analysis → Generate Output → Verify (Sandbox)
    → Review → Report → Await Approval
```

### Patch Classification
```
Diff Input → Parse Patch → Extract Features → Tokenize
    → Model Inference → Class Probabilities → Report
```

## Security Architecture

- Read-only repository access by default
- Sandboxed code execution (Docker, no network, resource limits)
- Secret scanning on ingestion
- Input validation on all API endpoints
- Audit logging for consequential actions
- Human approval gates for write operations
- No secrets in logs, reports, or frontend
