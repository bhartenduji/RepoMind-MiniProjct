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

The remaining architecture, report, and intelligence metrics still need versioned definitions and snapshot identity before this dictionary covers the full product.
