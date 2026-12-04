# RepoMind: University Presentation & Deployment Guide

> **Repository-Level Autonomous Software Engineering Intelligence Platform**  
> *A prototype of an extensible, multi-agent AI software engineer designed for real-world codebases.*

---

## 1. Executive Summary & Project Vision

RepoMind treats a software repository as an integrated, living engineering system rather than isolated text files. Traditional AI coding assistants operate on single prompts with narrow context windows. RepoMind bridges this gap through a 6-layer architecture:

1. **Layer A — Acquisition & Ingestion**: Clones local paths or any remote GitHub repository, auto-extracts files, enforces token-based private access, sanitizes secrets, and produces canonical file hashes.
2. **Layer B — Structural Understanding**: Syntax-aware AST parsing (Python, JavaScript, TypeScript, Java) extracting classes, methods, docstrings, lines, and call references.
3. **Layer C — Knowledge & Hybrid Retrieval**: In-memory and persistent graph models (NetworkX / Neo4j) combined with FAISS dense vector retrieval and semantic code embeddings.
4. **Layer D — Specialized Model Intelligence**:
   - **Patch Intelligence**: Distinguishes bug fixes from feature additions and refactoring with confidence metrics.
   - **Bug Investigation**: Formulates explicit root-cause hypotheses with severity ratings and linked test references.
   - **Architecture & Risk Scoring**: Computes PageRank centrality, cyclomatic complexity, circular dependencies, and change impact blast radii.
5. **Layer E — Multi-Agent Orchestration**: State-machine workflow coordinating *Planner*, *Explorer*, *Analyst*, *Test Generator*, *Code Reviewer*, and *Sandbox Verifier*.
6. **Layer F — Product Dashboard**: An 11-page React + TypeScript + Tailwind web suite with real-time analytics, graph viewers, diff inspections, and human-in-the-loop approval boundaries.

---

## 2. One-Click Demonstration Setup

RepoMind includes instant one-click runners for Windows, Mac/Linux, and Docker:

### Option A: Windows 1-Click Launch (Recommended for University Demo)
Double click or run in PowerShell/CMD:
```cmd
start_all.bat
```
This automatically:
- Launches the FastAPI backend on `http://localhost:8000`
- Launches the Vite React frontend on `http://localhost:5173`
- Launches your default browser directly into the RepoMind dashboard.

### Option B: Linux / macOS Launch
```bash
chmod +x start_all.sh
./start_all.sh
```

### Option C: Production Docker Compose
```bash
docker compose up --build
```
Access the application at `http://localhost:5173`.

---

## 3. University Live Presentation Script (5 to 10 Minutes)

Follow this step-by-step walkthrough to present RepoMind to evaluators, faculty, or interviewers.

### Step 1: System Overview & Architecture (1 Min)
- Open `http://localhost:5173/`.
- Point out the **System Health & Service Matrix**:
  - Show how RepoMind transparently displays live connectivity to SQLite/PostgreSQL, Graph engines, FAISS Vector index, and the Docker Sandbox.
  - Highlight the principle of **Zero Mock Data**: every number, status badge, and file count is derived from actual computation or database queries.

### Step 2: Indexing Any GitHub Repository (2 Mins)
- Navigate to **Repository Explorer** (`/repositories`).
- Click **"Add Repository"**:
  - **Public Repo Demonstration**:
    - Name: `Hello-World`
    - Source: `git_url` or `github`
    - URL: `https://github.com/octocat/Hello-World`
    - Click **Register & Index**.
    - Watch real-time indexing run: Git cloning, language discovery, AST parsing, symbol extraction, and FAISS vector embedding.
  - **Private Repo Demonstration & Token Resilience**:
    - Demonstrate entering a private repository link (e.g. `https://github.com/THE-ANUBHAV/lumina-secure`).
    - Show the **Index Failed Diagnostics Banner** explaining actionable credentials guidance.
    - Click **"Retry with Token"** modal, paste a GitHub Personal Access Token (PAT), and trigger immediate authenticated re-indexing without deleting the repository.
- Explore the **File Tree & Symbols**:
  - Click on any discovered file to view its line count, byte size, detected language, and extracted classes and functions.

### Step 3: Architecture Intelligence & Dependency Hotspots (1.5 Mins)
- Navigate to **Architecture Explorer** (`/architecture`).
- Showcase the repository's structural topology:
  - Modules, Classes, Functions, and their relationships (`IMPORTS`, `CALLS`, `DEFINES`).
  - Demonstrate automated detection of **Circular Dependencies** and **High-Coupling Hotspots** using graph algorithms.

### Step 4: AI Multi-Agent Engineering Workspace (2.5 Mins)
- Navigate to **AI Engineering Workspace** (`/workspace`).
- Enter an engineering prompt:
  > *"Analyze error handling and propose a robust unit test suite with input validation."*
- Click **"Run Multi-Agent Task"**:
  - Watch the live step-by-step execution across specialized agents:
    1. **Repository Explorer Agent**: Gathers relevant files and symbols.
    2. **Architecture Analyst Agent**: Analyzes blast radius and dependent call sites.
    3. **Bug Analyst Agent**: Diagnoses edge cases and error triggers.
    4. **Test Generator Agent**: Synthesizes verified unit test cases.
    5. **Code Review Agent**: Audits proposed diffs for security and memory patterns.
  - Inspect the **Retrieved Evidence Drawer** showing exact file paths, line ranges, and semantic retrieval scores.
  - View the **Proposed Changes Diff**:
    - Highlight the **Human-in-the-Loop Control Boundary**: consequential code modifications require explicit operator click on **"Approve Changes"** or **"Reject"**.

### Step 5: Patch Intelligence & Deep Learning Classifier (1.5 Mins)
- Navigate to **Patch Intelligence** (`/patch-intelligence`).
- Paste a sample Git diff or click a preset diff:
  - Demonstrate real-time classification into **Bug Fix**, **Feature**, or **Refactoring**.
  - Show the model confidence score, structural diff statistics (lines added/deleted, hunks, test/doc change detection, entropy).
  - Point out the **Classification Provenance** note validating whether inference came from the PyTorch neural network or the deterministic baseline.

### Step 6: Code Review, Bug Investigation & Verification (1 Min)
- Show **Bug Investigation** (`/bug-investigation`) with strictly labeled *Hypothesis* vs *Confirmed* diagnostic findings.
- Show **Code Review** (`/reviews`) with severity-categorized static and security audits.
- Show **Test Generation & Verification** (`/verification`):
  - Illustrate sandboxed execution. If Docker is running, show live test execution outputs; if Docker is stopped, show honest, non-fabricated `BLOCKED` status reporting.

---

## 4. Production Deployment & Cloud Hosting

RepoMind is designed to scale from a single laptop prototype up to cloud deployments.

### Local Development / Evaluation Mode
- **Database**: SQLite with `aiosqlite` (zero setup, stored at `repomind.db`)
- **Graph Engine**: In-memory NetworkX store with JSON snapshot persistence
- **Vector Engine**: FAISS CPU index with `sentence-transformers` embeddings
- **Sandbox**: Local subprocess or Docker

### Production Enterprise Deployment
1. **Database**: Swap `DATABASE_URL` in `.env` to PostgreSQL:
   ```env
   DATABASE_URL=postgresql+asyncpg://repomind_user:securepassword@postgres-host:5432/repomind
   ```
2. **Graph Store**: Enable Neo4j cluster:
   ```env
   NEO4J_URI=bolt://neo4j-host:7687
   NEO4J_USER=neo4j
   NEO4J_PASSWORD=strongpassword
   ```
3. **Execution Sandbox**: Enable Docker daemon with memory limits:
   ```env
   DOCKER_SANDBOX_ENABLED=true
   SANDBOX_MEMORY_LIMIT=512m
   SANDBOX_TIMEOUT_SECONDS=60
   ```
4. **Reverse Proxy & TLS**:
   - Deploy `docker-compose.yml` behind Traefik, Caddy, or Nginx with automatic Let's Encrypt SSL certificates.

---

## 5. Verification Checklist & Test Coverage

RepoMind has verified test coverage:

- **Backend Pytest Suite**: 64 passing unit and integration tests (`python -m pytest tests/ -v`).
  - Covers Health, Capabilities, Repository CRUD, Ingestion Pipelines, Secrets Scanning, AST Parsers, NetworkX & FAISS retrieval, Analysis API, Workflows, Bug/Patch Intelligence, Verification, and Reports.
- **Frontend Production Build**: Zero TypeScript errors (`npm run build` succeeds cleanly via Vite).
- **Security & Provenance**: Zero simulated or hardcoded fake metrics; all data is strictly computed.
