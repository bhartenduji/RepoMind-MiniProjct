# RepoMind Deployment & University Demo Guide

This guide details how to demonstrate RepoMind as an extendable, production-grade Multi-Agent AI Software Engineering Intelligence Platform and deploy it locally or to the cloud.

---

## 1. University Project Prototype Walkthrough (Recommended Demo Flow)

### Step 1: Onboard a Live GitHub Repository
1. Open the Dashboard at `http://localhost:5173`.
2. Click **"Register & Index Repo"** or go to the **Repository Explorer** tab.
3. Select **"GitHub / Git URL"**.
4. Enter a name (e.g., `fastapi-sample` or your project name) and any public repository link:
   - Example: `https://github.com/tiangolo/fastapi.git` (or any small Python/JS repository).
5. Click **"Create & Index"**.
6. **What happens live**:
   - RepoMind clones the remote repository into `./repos/<repo_id>`.
   - The multi-language AST parser walks files, extracts function/class symbols, and checks for secrets.
   - The Knowledge Layer builds the dependency graph and indexes vector embeddings into FAISS.

### Step 2: Architecture Graph Exploration
1. Navigate to **Architecture Explorer**.
2. Show the interactive dependency graph of modules, classes, and imports.
3. Point out the **Circular Dependency Detection**, **High-Coupling Hotspots**, and **Layer Boundary Violation** alerts.

### Step 3: Natural Language Engineering Workspace
1. Navigate to **AI Engineering Workspace**.
2. Type an inquiry: `"Where is authentication defined and how are user sessions handled?"`
3. Observe:
   - The **Planner** selects the **Repository Explorer** and **Architecture Analyst**.
   - Grounded vector + graph evidence items are retrieved with exact file paths and line ranges.

### Step 4: Patch Intelligence & Intent Classification
1. Navigate to **Patch Intelligence**.
2. Paste a Git diff or select the preset bug-fix / feature buttons.
3. Show:
   - The PyTorch Transformer + MLP feature extraction (lines added/deleted, hunks, test change detection, change entropy).
   - The intent prediction badge and transparent heuristic provenance.

### Step 5: Test Generation & Sandboxed Verification
1. Navigate to **Test Gen & Verification**.
2. Select a target function to generate a PyTest regression test.
3. Run verification to demonstrate container isolation, command allowlisting, and the bounded repair loop.

---

## 2. Deployment Options

### Redeploy the existing Azure VM

Run these commands on the VM from the RepoMind checkout. The deployment uses the existing root-owned `/etc/repomind/backend.env` for the public hostname and private settings. The Compose project name `repomind` selects the existing database, repository and certificate volumes.

```bash
git pull --ff-only origin main
sudo docker build -t repomind-verify:v1 backend/sandbox
sudo install -D -m 0644 backend/sandbox/azure/bridge.py /usr/local/lib/repomind-verify/bridge.py
sudo install -m 0644 backend/sandbox/azure/repomind-verify*.socket backend/sandbox/azure/repomind-verify*@.service /etc/systemd/system/
sudo systemctl daemon-reload
sudo systemctl enable --now repomind-verify.socket repomind-verify-health.socket
sudo docker compose -p repomind --env-file /etc/repomind/backend.env -f docker-compose.yml -f compose.azure.yml --profile neo4j up -d --build
curl -fsS http://127.0.0.1:8000/api/v1/health
```

The Azure build packages the publisher's full-precision ONNX encoder and tokenizer for the default MiniLM model. Docker verifies both downloads against pinned checksums. The first search opens the packaged model locally. The standard Sentence Transformers loader can still use the persistent `embedding-cache` volume for other models or if the packaged model fails to load.

Once the backend is ready, `services.docker_sandbox` should read `available`. The backend sends tests to `runner.sock` and readiness checks to `health.sock` on the same private mount. This lets the dashboard check the Docker test image while both execution slots are busy.


### Option A: Local / Laptop Demo (Fastest)

```bash
# Terminal 1: Backend
cd c:\REPOMIND\backend
python -m uvicorn app.main:app --host 0.0.0.0 --port 8000

# Terminal 2: Frontend
cd c:\REPOMIND\frontend
npm run dev -- --host
```
Access from any browser on your machine or local university network (`http://<your-ip>:5173`).

---

### Option B: Docker Compose (Self-Contained)

Deploy both frontend and backend in unified containers:

```bash
cd c:\REPOMIND
docker compose up --build -d
```
- Frontend UI: `http://localhost:5173`
- Backend API Docs: `http://localhost:8000/docs`

---

### Option C: Cloud Deployment (AWS / GCP / DigitalOcean / Render)

1. **Backend Service**:
   - Deploy `backend/` as a container on **Render**, **Railway**, **AWS ECS**, or **Google Cloud Run**.
   - Set environment variables from `.env.example`:
     ```env
     APP_ENV=production
     DATABASE_URL=sqlite+aiosqlite:///./data/repomind.db
     DOCKER_SANDBOX_ENABLED=false
     ```
2. **Frontend Service**:
   - Deploy `frontend/dist` on **Vercel**, **Netlify**, or **Cloudflare Pages**.
   - Set `VITE_API_BASE_URL=https://your-backend-url.com/api/v1` during build.

---

## 3. Extensibility & Future Work (Key University Talking Points)

- **Contrastive Learning Fine-Tuning**: The `RetrievalAnalyzer` interface is pre-architected to swap out the baseline MiniLM with a custom contrastive code-embedding model.
- **Multiclass Patch Classification**: The `HybridPatchClassifier` model class in `app/models/patch_intelligence/model.py` already includes multi-head outputs for 9 patch categories (`bug_fix`, `feature`, `refactoring`, `documentation`, `test`, `dependency`, `config`, `performance`, `security`).
- **Distributed Neo4j Graph Scale**: Simply point `NEO4J_URI` in `.env` to a managed Neo4j cluster to scale from in-memory NetworkX to millions of repository nodes.
