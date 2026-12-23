# RepoMind product work

## Implemented on GitHub main

- A bundled, fictional Atlas Notes repository is indexed on hosted startup and visible to every signed-in user. It is read only. Users can inspect its files, architecture, and reports before connecting their own code.
- The Settings page lists each installed capability's runtime status, version, method, supported languages, required inputs, known limitations, and last invocation in the current server run. Evaluation metrics are shown only when an evaluation artifact is installed; a smoke check is not presented as a quality score.
- Existing repository access controls continue to scope private repositories to their owners and explicitly shared teams.
- Queued indexing and workflows recheck repository edit permission when they start. If access was revoked while waiting, the job is blocked.
- Reports now distinguish generation time from the indexed commit, index status, and index completion time. The demo repository records a completed indexing job.
- The Add Repository dialog checks GitHub access, the selected or default branch, primary language, and reported repository size before registration. Direct API clients can still register without this optional preflight.
- Team membership and repository share changes create audit events that team leads can inspect in the People workspace. Administrator role decisions already have their own decision history.
- The architecture score is a disclosed structural heuristic: 12 points per detected dependency cycle, 8 per layer violation, and 3 per hotspot. It returns no score without graph evidence and does not claim model confidence.
- Repository Explorer displays the current indexing stage, percentage, and recorded failure reason. It polls only the lightweight status endpoint during indexing, then refreshes the file inventory when indexing finishes.
- Patch Intelligence can import a real GitHub pull request diff by number for the selected repository. The server applies repository read permissions, uses its stored GitHub token for private repositories, and caps imports at 1 MB before analysis.
- Change proposal decisions now require the repository owner or a team lead on a team with edit access. Proposals record the creating user ID and the deciding user ID alongside the decision; ordinary repository editors cannot self-approve through the API.
- Team Lead membership now requires an Admin-approved Team Lead or Admin account role. Demoting that account role immediately removes team management and proposal decision authority, even if its team membership row remains.
- Git clone failures now give actionable access, missing repository, missing branch, and network guidance in the indexing job. Raw Git diagnostics are not returned to the workspace.
- Hosted password sign-in now sends an email code only after a correct password and issues a session only after the code is verified. Password-based accounts cannot bypass that flow through passwordless email verification. Local development without SMTP keeps its existing direct password flow; production requires SMTP for password sign-in.
- Database-backed per-address limits now block password sign-in after five failures in 15 minutes and cap email code sends at six per hour, in addition to the existing 60-second resend delay. Keys are HMAC hashes of email addresses; the counters work across API workers using the same database.
- Network-wide abuse limits now add a 30-failure/15-minute password ceiling, a 30-code/hour OTP ceiling, and a 10-registration/hour public-registration ceiling. The network key uses the direct socket peer and does not trust spoofable forwarding headers.
- OAuth callback attempts are also capped at 20 per network per hour before provider exchange, preventing callback flooding from consuming provider or server resources.
- `docs/OPERATIONS_RECOVERY_RUNBOOK.md` documents a maintenance-window backup, disposable restore drill, checksum verification, and recovery/rollback sequence without copying secrets into backups.
- Code review findings now include the source file and line, review rule version, indexed commit when available, and checkout base commit. A proposed diff may target a future revision, so its checkout commit is identified as the base rather than the resulting revision.
- Repository creation, settings changes, index requests, and removal now create actor-stamped audit records. Owners can inspect the latest 100 events through the repository audit API and recent activity in People & Permissions; records contain changed field names and job IDs but never access tokens or request bodies.
- Stored repository access tokens now use authenticated encryption. Existing plaintext values migrate transactionally during backend startup; a previous key can be supplied temporarily for rotation. Owners can revoke a stored token through the repository update API.
- Editors can start indexing a shared repository, but only its owner can replace the stored private-repository token during that request. The owner can also revoke the stored token from People & Permissions.
- HTML reports escape the repository title, sanitize rendered Markdown, and run under an opaque-origin browser sandbox. A missing renderer shows plain Markdown instead of inserting untrusted HTML. Report endpoints return generic errors to clients while logging details server-side.
- Architecture responses identify the indexed commit and index status. Users can export a deterministically ordered JSON snapshot with a checksum, and search results can jump directly to a subsystem with its connections focused.
- A verified SQLite snapshot script and daily systemd timer are provided for the Azure VM. They retain 14 days of local database copies; Azure installation, off-site replication, and a full-volume restore drill are still pending.

## Deployment status (2026-12-23)

Azure backend was redeployed from GitHub `main` and verified on `6d2356c`. The Azure Run Command output recorded the exact checkout revision and a production health response reporting database, Neo4j, Docker Sandbox, and FAISS as available. The public health endpoint independently returned the same healthy service set. A live GitHub sign-in reached the workspace; Repository Explorer listed 12 indexed repositories, including Atlas Notes (Demo). The demo showed 6 files and 23 AST symbols. Its architecture topology rendered 3 subsystems, 4 connections, and 35 components. Its report page loaded, and PDF export produced a valid one-page, 2,498-byte report. A fresh RepoMind index completed after building graph and embeddings for 1,543 code chunks; the explorer showed 345 files, 3,106 AST symbols, 26 test files, and zero parse errors. The refreshed architecture rendered 70 subsystems, 79 connections, and 3,673 components. A second live GitHub sign-in opened the workspace and confirmed rendered Level 1 system and Level 2 package Mermaid diagrams, the Level 3 quality panel, Level 4 symbol hierarchy, a focused ER diagram, and the API sequence diagram. Private-repository access remains to be checked separately.

The backend was then rebuilt from GitHub main `c7eadcd` with repository lifecycle audit records. Its first immediate health probe ran while the new container was starting and returned an empty reply. A subsequent public health request returned healthy production status with database, Neo4j, Docker Sandbox, and FAISS available. The signed-in owner could open the new RepoMind audit endpoint (an empty list because no post-deployment action had occurred); requesting the read-only demo repository's audit returned an owner-only denial. Local repository and access tests passed, 12/12.

The frontend was rebuilt from `dfb3f74`. On the live People & Permissions page, selecting the owner-controlled RepoMind repository showed the new Repository activity section and the expected empty-state message. The frontend production build passed locally before deployment.

The Azure Run Command output supplied on 2026-12-23 confirmed release `d4c010d`, including a pre-release database snapshot, healthy production status, and database, Neo4j, Docker Sandbox, and FAISS all available. The release script reported zero encrypted and zero legacy repository tokens. This confirms the encrypted-token and HTML report code was deployed, but no live private-token migration or browser report security check has been completed. GitHub main has since advanced beyond that revision; later architecture export and backup timer changes still need deployment and live verification.

## Next product gates

1. Guided repository onboarding: add GitHub App installation for private repositories without personal access tokens. Common Git clone failures now give specific recovery actions; other indexing failures still need deeper diagnosis.
2. Evidence and provenance: attach commit, index snapshot, engine version, and source locations to every metric and finding. Report-level provenance and code review finding provenance are implemented; other finding and metric families remain.
3. Architecture at scale: filters and focus views that preserve readable layouts for large graphs, with file-level evidence and stable exports.
4. Pull request intelligence: connect imported PR findings to impacted code and verification evidence, and measure false positives.
5. Team readiness: extend audit coverage beyond team access, proposal decisions, and repository lifecycle actions; review tenant isolation and secret handling, and run realistic load tests before wider organizational use.

Integration of the team's high-end models is **deferred**. It requires an explicit go-ahead after the other product gates and will include versioned artifacts, compatibility checks, evaluations, and a safe rollback path.
