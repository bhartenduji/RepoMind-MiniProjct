# RepoMind

RepoMind is a local repository intelligence workspace. The integrated application uses the approved React frontend in frontend/ and the original FastAPI service in backend/.

## Final runtime layout

    REPOMIND/
    |-- Start-RepoMind.bat
    |-- Start-RepoMind.ps1
    |-- Stop-RepoMind.bat
    |-- Stop-RepoMind.ps1
    |-- frontend/                          approved React + TypeScript + Vite UI
    |-- backend/
    |   |-- app/                            original FastAPI API and services
    |   |-- repomind.db                     active SQLite database
    |   |-- artifacts/faiss_index/          existing vector index
    |   |-- artifacts/patch_model/          trained patch artifacts
    |   |-- repos/                          existing repository checkouts
    |   |-- neo4j-data/                     empty future target; not mounted
    |-- .venv/                              existing Python environment
    |-- docs/neo4j-storage-migration-plan.md

Archived frontends, backups, staging directories, databases, models and checkouts remain preserved. The launcher uses this project's .venv, backend/ and frontend/ only. It does not start the old repotest frontend or backend.

## Architecture and technology

- Frontend: React, TypeScript, Vite, Tailwind CSS, React Router and Recharts.
- Backend: Python 3.10 or newer, FastAPI/Uvicorn, Pydantic Settings and SQLAlchemy.
- Persistence: SQLite at backend/repomind.db by default; PostgreSQL is supported by backend configuration.
- Retrieval and graph: cached Sentence Transformers embeddings, FAISS, and Neo4j with an in-memory fallback.
- Analysis: repository cloning/indexing, architecture and dependency analysis, bug investigation, patch intelligence, code review, impact/risk analysis, reports and the multi-agent workflow.
- Verification: Docker sandbox with configured restrictions. API operations are versioned under /api/v1.

Backend runs with backend/ as its working directory so relative database, repository and artifact paths use existing REPOMIND data. The Windows launcher reuses a working .venv and installs dependencies when the environment needs repair.

## Start and stop

Run `start_all.bat` or `Start-RepoMind.bat` from Explorer or a terminal. If the copied .venv points to Python on another computer, the launcher saves it as .venv.backup-* and creates a new .venv using an installed Python. First-time installation requires access to the configured Python package index. If frontend dependencies are missing, run `npm ci` in frontend/.

Preferred local URLs:

- Frontend: http://127.0.0.1:5176
- Backend: http://127.0.0.1:8000
- OpenAPI UI: http://127.0.0.1:8000/docs
- OpenAPI JSON: http://127.0.0.1:8000/openapi.json

If ports are occupied, the launcher searches backend ports 8000-8099 and frontend ports 5176-5199 without terminating listeners. It passes the selected backend origin to Vite and sets AUTH_ORIGIN to the selected browser origin. Logs and launcher state are under %LOCALAPPDATA%\RepoMind\.

Run Stop-RepoMind.bat to stop only launcher-recorded processes whose PID, executable path and start time still match. Docker Desktop, Neo4j, SQLite, checkouts and models remain running. The compatibility start_all.bat and start_all.sh delegate to the canonical launcher.

Do not run the separate Docker Compose full-stack setup at the same time; it defines additional frontend/backend services.

## Demo and Secure modes

Demo Mode is the current local default: AUTH_REQUIRED=false in backend/.env. Workspace routes are directly accessible without mandatory login. Existing authentication, password handling, sessions and repository ownership checks remain in the backend.

### GitHub sign-in

1. Start RepoMind and open **Sign in → Set up GitHub sign-in** to copy the callback URL. With the default Windows launcher URL, it is `http://127.0.0.1:5176/api/v1/auth/github/callback`.
2. [Register a GitHub OAuth app](https://docs.github.com/en/apps/oauth-apps/building-oauth-apps/creating-an-oauth-app). Set the homepage to the frontend URL printed by the launcher and the authorization callback to the URL from step 1.
3. Generate a Client Secret on GitHub. Set `GITHUB_CLIENT_ID` and `GITHUB_CLIENT_SECRET` in the local `backend/.env`. If `AUTH_SECRET` is missing, generate a session-signing value with `python -c "import secrets; print(secrets.token_urlsafe(48))"` and save it there as `AUTH_SECRET`. Keep the secrets out of version control.
4. Reopen the sign-in dialog and choose **Continue with GitHub**. If `AUTH_ALLOWED_EMAILS` contains addresses, sign in with a GitHub account that has at least one of those addresses verified.

Set `AUTH_REQUIRED=true` and restart RepoMind if you want to require sign-in to enter the workspace. In protected mode with an email allowlist, new users must verify their address through OAuth or an email code. For manual startup, set `AUTH_ORIGIN` to the exact frontend address serving the same-origin API proxy.

## AI models and offline operation

The launcher sets HF_HUB_OFFLINE=1, TRANSFORMERS_OFFLINE=1 and disables hub telemetry for its child services. Existing embedding caches, trained patch artifacts and FAISS data are reused. Startup does not download weights, retrain models or replace indexes.

The seven local intelligence capabilities are patch, code, bug, impact, architecture, retrieval/embedding and engineering-risk analysis. Optional cloud LLM assistance needs separate credentials.

## Required services and Neo4j storage

Docker Desktop provides sandbox verification. When `NEO4J_URI` points to a local Bolt endpoint, the Windows launcher finds the existing Neo4j service for this Compose project and starts it if its published port matches. It also recognizes an existing legacy `repotest-graph-neo4j-1` container on that port. If Docker Desktop is still starting, the launcher opens the workspace and briefly waits for the engine before checking for the container again.

The Compose Neo4j service stores graph data in the `repomind-neo4j` named volume. The launcher starts the existing container with its existing storage. For a new local setup, configure `NEO4J_URI`, `NEO4J_USER`, and `NEO4J_PASSWORD` in `backend/.env`, then provision only the graph service with `docker compose --env-file backend/.env --profile neo4j up -d neo4j` from the project root. Set `NEO4J_URI` to `bolt://127.0.0.1:7687` for the default Compose ports and `NEO4J_USER` to `neo4j`.

SQLite remains at backend/repomind.db. Startup and shutdown do not reset or migrate database records or repository data.

## Troubleshooting and known limits

- Inspect %LOCALAPPDATA%\RepoMind\Logs\ for backend/frontend logs.
- Occupied ports are never killed; the launcher searches the documented local ranges.
- If Neo4j is unavailable, check `docker compose --profile neo4j ps --all neo4j`, the Bolt URI and credentials in `backend/.env`, and the Neo4j card in Settings & Status.
- If the first dependency install fails, review the pip error and run the launcher again after resolving it.
- docker-compose.yml remains a separate optional deployment configuration and is not the local launcher path.
- React Router future warnings and Vite bundle-size warnings are non-blocking.

The focused startup checks cover Python imports, Docker/Neo4j readiness, backend OpenAPI and health, Vite proxy health and local URLs. Do not reset live data to test startup.
