# Repository inventory metric dictionary

Version: `repository_summary_v1`. The `/api/v1/repositories/{id}/summary` response returns this version, the definitions below, repository status, indexed commit, completed indexing job ID, and completion time. The Repository Explorer shows them under **What these counts include**.

These metrics cover database records for one repository. They describe the last published inventory, not the live GitHub branch. When a new index is running, the displayed commit remains the last published commit. An index that fails before publishing has no new snapshot. The index job ID and completion time can be unavailable for older or registered repositories.

| Metric | Numerator / definition | Denominator | Unit |
| --- | --- | --- | --- |
| File count | Indexed file records for the repository, including recorded non-source files | None | Files |
| Symbol count | Extracted AST symbol records for those files | None | Symbols |
| Test files | Indexed file records classified as tests | File count | Files |
| Parse errors | Indexed file records carrying a parse error | File count | Files |
| Modules | Distinct non-root parent directories of indexed files; nested directories count separately | None | Directories |
| Language distribution | Indexed file records with a detected language, grouped by language | File count | Files per language |

These denominators explain scope; the API returns counts, not percentages. Parse-error count does not include a file that failed before a file record was created. Language counts can sum to less than file count when a file has no detected language. Graph components, dependency connections, repository files, and AST symbols are different entities and are not expected to have equal totals.

Other intelligence metric families still need versioned definitions and snapshot identity before this dictionary covers the full product.

## Analysis response provenance

Version: `analysis_provenance_v1`. Patch, bug, impact, architecture, and engineering-risk responses can include a provenance envelope. It reports the engine name and version, the declared input scope, source locations when the analysis returns them, and the latest completed repository index identity when the request is tied to a repository.

`repository_snapshot` means the response is associated with the repository's latest completed index job and indexed commit recorded at request time. It is not a claim that every finding was derived from every file in that snapshot. `submitted_diff`, `submitted_snippet`, `submitted_signals`, and `repository_unavailable` distinguish caller-provided material or missing repository state from an indexed snapshot. Missing fields mean the related metadata was not available; they do not imply complete evidence. Source locations are deduplicated and capped at 100 entries. Engine version labels identify the selected implementation; they are not evaluation scores.

## Architecture graph metrics

Version: `repository_architecture_v1`. The architecture response and JSON export include this version, the indexed commit and status, the latest completed indexing job ID and completion time when available, and the graph query depth limit (currently 5).

The architecture response also includes `graph_state`: `ready` when graph nodes are returned, `indexing` when the repository is currently indexing and no graph nodes are available, `reindex_required` when indexed file records exist but the graph snapshot is missing, and `empty` when no graph nodes or indexed files are recorded. An empty graph is not treated as a successful architecture extraction. The Architecture page starts a re-index only after an explicit user action.

| Metric | Definition | Unit |
| --- | --- | --- |
| `total_nodes` | Nodes returned by the repository graph query for this indexed repository snapshot | Graph nodes |
| `total_edges` | Relationships returned by that query; parallel relationships count separately | Graph relationships |
| `node_counts_by_type` | `total_nodes` grouped by node label | Nodes per type |
| `edge_counts_by_type` | `total_edges` grouped by relationship type | Relationships per type |

These are counts in the graph query result, not a claim that every discovered file or relationship is present. The depth limit bounds the returned subgraph. An unavailable index job ID or completion time means there is no recorded completed indexing job for that repository in the current database.

## Repository report metrics

Version: `repository_report_v1`. The report JSON and Markdown include definitions; the Reports page exposes them in a collapsible panel. The brief PDF includes the definition version and keeps the full methodology in the workspace report.

| Metric | Definition | Denominator / scope |
| --- | --- | --- |
| `total_files` | Stored file records, including non-source record types | None |
| `source_files_count` | Records not classified as test, config, or docs, using the report's classification precedence | `total_files` |
| `test_files_count` | Records classified by test file type or a path containing `test` | `total_files` |
| `total_symbols` | Stored symbol records; extraction coverage depends on snapshot and parser support | `total_files` |
| `total_lines` | Sum of stored line counts; missing/zero counts do not prove source completeness | `total_files` |
| `test_ratio` | Test-file count divided by source-file count, times 100; not code coverage | `source_files_count` (minimum 1 for division) |
| `symbols_per_file` | Stored symbol count divided by stored file count, rounded to one decimal | `total_files` (minimum 1 for division) |
| `parse_errors_count` | Stored file records with a parse error; pre-record failures are excluded | `total_files` |
| `structural_score` | 100 minus 12 per cycle, 8 per layer violation, and 3 per hotspot, clamped to 0–100 | Not model accuracy or a security rating |
| `api_endpoint_count` | Route declarations extracted from checkout files readable when the report is generated | Static extraction scope; zero may also mean checkout content is unavailable |
| `database_table_count` | Table/entity declarations extracted from readable checkout files | Inferred static definitions, not live database state |
| `secret_like_config_key_count` | Configuration names classified as secret-like | Not confirmed credential values |

## Code review feedback

Version: `review_feedback_v1`. A reviewer may submit one current structured signal per finding: `useful`, `incorrect`, or `needs_context`. Signals are scoped to the reviewer's repository access and retained without diff text, source snippets, suggestions, or diagnostic output. These are reviewer opinions for later analysis; `incorrect` is not automatically counted as a confirmed false positive, and no accuracy or false-positive rate is reported until a reviewed evaluation set and denominator are defined.
