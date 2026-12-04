# Neo4j storage migration plan

## Current state

The existing container is repotest-graph-neo4j-1 running Neo4j 5.26 Community. Its graph data bind mount is C:\Users\hp\Downloads\repotest\backend\neo4j-data to container /data; logs use a Docker-managed volume. Credentials remain in the ignored backend environment file and are not recorded here.

An authenticated graph query previously returned 596 nodes and 2,394 relationships. Record fresh counts and configuration before a future migration, without recording credentials.

## Prepared target and approval gate

Prepared target: REPOMIND/backend/neo4j-data/. It is empty and is not mounted by the current container. No container, graph data, authentication data or mount was changed during Phase 8. Migration requires approval before replacing the container or changing storage.

## Reversible procedure

1. Schedule a maintenance window and confirm RepoMind can tolerate temporary Neo4j downtime.
2. Record the image/version, mounts, database names, graph counts, plugins, memory settings and authentication configuration. Keep secrets in the existing protected environment only.
3. Stop RepoMind writes and cleanly stop the existing Neo4j server. Never copy /data or its host directory while Neo4j is running.
4. With the server stopped, create a Neo4j-supported consistent offline dump of the application database. Preserve system/authentication configuration using the supported procedure for this exact Community version. Store the dump separately.
5. Validate the dump and checksum. Keep the original container and repotest data untouched as the rollback source.
6. Only after approval, create an independent target on the same compatible Neo4j version with existing credentials and a REPOMIND-owned bind mount or named volume. Do not overwrite the original directory.
7. Restore through the supported procedure. Verify authentication, graph counts and representative queries before changing RepoMind's Neo4j URI.
8. Point only the REPOMIND backend at the new storage, restart it and verify Settings health and graph-backed functionality.
9. Roll back by restoring the old backend URI and starting the original container on its untouched mount. Retain both locations through verification.

A live-directory copy is not a consistent backup. No dump or migration was performed because a running Community database cannot be consistently dumped online. Keep the current container and mount until the maintenance/approval step.
