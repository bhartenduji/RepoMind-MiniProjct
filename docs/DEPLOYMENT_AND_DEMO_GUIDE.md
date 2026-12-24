# RepoMind Deployment & University Demo Guide

This guide details how to demonstrate RepoMind's current prototype and deploy it locally or to the existing Azure VM. Check `PRODUCT_EXECUTION_STATUS.md` before presenting unreleased roadmap features.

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

The latest Azure application release recorded in [PRODUCT_EXECUTION_STATUS.md](PRODUCT_EXECUTION_STATUS.md) is `76f785e`; GitHub `main` has since advanced through `1d297e1`, and those commits are not yet confirmed on the VM. The public health endpoint currently responds healthy, but it does not expose the deployed revision. After signing into Azure,
run the command below through **VM → Run command → RunShellScript**. It pulls only
fast-forward changes, makes a verified SQLite backup outside the app's data volume, rebuilds the backend and
frontend, and prints the revision, health, service status, and encrypted-token counts.
It uses the existing `/etc/repomind/backend.env` and preserves the existing repository
and certificate volumes. Do not paste credentials into the command.

```bash
set -eu
cd /home/azureuser/repomind
git -c safe.directory=/home/azureuser/repomind pull --ff-only origin main
bash scripts/azure_release.sh
sudo bash scripts/install_azure_backup_timer.sh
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
