"""Definitions for the repository inventory metrics shown in the workspace."""

REPOSITORY_SUMMARY_METRIC_VERSION = "repository_summary_v1"

REPOSITORY_SUMMARY_METRICS = {
    "file_count": {
        "unit": "files",
        "definition": "Indexed file records for this repository, including non-source files that were recorded by discovery.",
        "denominator": None,
    },
    "symbol_count": {
        "unit": "symbols",
        "definition": "AST symbol records extracted from indexed files for this repository.",
        "denominator": None,
    },
    "test_file_count": {
        "unit": "files",
        "definition": "Indexed file records classified as test files.",
        "denominator": "file_count",
    },
    "parse_errors": {
        "unit": "files",
        "definition": "Indexed file records with a recorded parse error; this excludes files that failed before a record was created.",
        "denominator": "file_count",
    },
    "module_count": {
        "unit": "directories",
        "definition": "Distinct non-root parent directories of indexed file records; nested directories count separately.",
        "denominator": None,
    },
    "language_distribution": {
        "unit": "files per language",
        "definition": "Indexed file records with a detected language, grouped by language.",
        "denominator": "file_count",
    },
}
