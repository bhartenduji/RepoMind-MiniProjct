# RepoMind — current gaps

**Updated:** 2026-12-24. This document distinguishes implemented capabilities from release gates. See [PRODUCT_EXECUTION_STATUS.md](PRODUCT_EXECUTION_STATUS.md) for deployment evidence.

## Runtime and deployment

- The last public Azure health check recorded in this work session returned HTTP 200 with the database, Neo4j, Docker Sandbox, and FAISS available. That proves service reachability at the time of the check, not load capacity or recovery after a failure.
- The backend's default database is SQLite. The daily, 14-day local SQLite backup timer and integrity check are installed on Azure; the first scheduled-service snapshot succeeded and the timer is active. An off-site copy, full volume backup, and disposable-environment restore drill remain necessary before production use.
- The latest Azure application revision with release evidence in [PRODUCT_EXECUTION_STATUS.md](PRODUCT_EXECUTION_STATUS.md) is `76f785e`. GitHub `main` has advanced beyond that revision and is not verified on Azure. Earlier GitHub login, demo-repository browsing, topology graph, and one-page PDF export checks passed. A fresh RepoMind index finished with 345 files, 3,106 symbols, and no parse errors; its 3,673-component topology rendered. The Level 1 and Level 2 Mermaid diagrams, symbol hierarchy, focused ER diagram, and API sequence diagram also rendered in the live workspace. Authenticated PR review and private repository isolation still need live checks on the new release.
- The Android package and browser workspace need separate release checks for login, repository access, and report behavior after each frontend or backend change.

## Security and operations

- Authentication, OAuth sign-in, sessions, role approval, team sharing, and repository access checks are implemented. The central guard covers vendor `+json` bodies, with private-route regression checks across analysis and write actions. Graph traversal and hybrid retrieval reject foreign-repository nodes even if a cross-repository edge exists. A broader tenant isolation review and security test pass are still required before organizational rollout.
- Hosted password sign-in now requires a correct password and an emailed code before session creation. Shared database counters limit failed password attempts and email code sends per address, plus network-wide password, OTP, public-registration, and OAuth callback abuse limits.
- Repository access tokens are encrypted in the repository database. Existing plaintext values migrate on backend startup; a PATCH with an empty token revokes the stored credential. Keep the encryption secret stable and backed up outside the database. GitHub App installation remains preferable to long-lived personal tokens for organizational onboarding.
- Team access, repository lifecycle, review, test generation, verification, workflow, and proposal actions have recorded actors. Other sensitive actions still need a consistent audit trail; retention and access rules beyond owner-only repository history remain to be defined.
- Repository removal now purges hosted checkout and indexed/application data, but database snapshots can retain pre-removal records for up to the configured 14-day retention. Developers' local source folders are intentionally left untouched because RepoMind does not own them.
- Docker verification has network-disabled, short-lived containers on the Azure deployment. Run a dedicated container escape and resource exhaustion review before treating it as a multi-tenant isolation boundary.

## Product and evidence

- A pre-indexed demo repository and model/engine readiness view are implemented on GitHub main. New users still need GitHub App installation for private repository onboarding without personal access tokens.
- Reports carry index commit and generation provenance. Code review findings now carry source location, rule version, indexed commit when available, and checkout base commit. Other finding and metric families still need this evidence.
- Repository inventory and architecture graph counts now include versioned definitions and index snapshot identity in their APIs; the Explorer exposes the architecture count scope. Report and intelligence metrics still need consistent definitions and scope.
- Large architecture graphs now have a stable JSON export, search jump, relationship filter, strongest-link view, and evidence-based cycle rings on GitHub main. They still need live release checks and scale tests across repositories of different sizes.
- A public health load smoke is recorded in [LOAD_TEST_RESULTS.md](LOAD_TEST_RESULTS.md): all requests succeeded, but 20-way concurrency produced a median ~4.9 s latency. Backend/proxy timing and capacity tuning are still required.
- PR diff import is implemented, and the review API rechecks the imported content against GitHub before retaining the PR number and canonical URL at review and finding level. Review findings now link to graph impact results and, when the reviewer selects a same-repository run, a verification result. False-positive evaluation on a reviewed PR set remains.
- The local intelligence capabilities are baselines. The team's high-end model integration remains pending until explicitly authorized; its evaluation and deployment gates are tracked in [model-roadmap.md](model-roadmap.md).

## Release evidence still needed

1. Check private repository access on Azure, and repeat the workspace journey after later runtime changes.
2. Run backup and restore, load, and isolation exercises against a disposable environment with production-like settings.
3. Pilot onboarding and PR analysis with external teams, record failure cases, and evaluate whether outputs are accurate and useful.
