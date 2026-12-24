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

ARCHITECTURE_METRIC_VERSION = "repository_architecture_v1"

ARCHITECTURE_METRICS = {
    "total_nodes": {
        "unit": "graph nodes",
        "definition": "Nodes returned by the repository graph query for this indexed repository snapshot.",
        "denominator": None,
    },
    "total_edges": {
        "unit": "graph relationships",
        "definition": "Relationships returned by the same repository graph query; parallel relationships are counted separately.",
        "denominator": None,
    },
    "node_counts_by_type": {
        "unit": "nodes per type",
        "definition": "The total_nodes count grouped by each graph node label.",
        "denominator": "total_nodes",
    },
    "edge_counts_by_type": {
        "unit": "relationships per type",
        "definition": "The total_edges count grouped by each relationship type.",
        "denominator": "total_edges",
    },
}

REPORT_METRIC_VERSION = "repository_report_v1"

REPORT_METRICS = {
    "total_files": {
        "unit": "files",
        "definition": "File records currently stored for this repository, including source, test, configuration, documentation, generated, binary, and unknown records.",
        "denominator": None,
    },
    "source_files_count": {
        "unit": "files",
        "definition": "File records not classified as tests, configuration, or documentation; category checks use this precedence.",
        "denominator": "total_files",
    },
    "test_files_count": {
        "unit": "files",
        "definition": "Records classified as tests by file type or a case-insensitive path containing the word test.",
        "denominator": "total_files",
    },
    "total_symbols": {
        "unit": "symbols",
        "definition": "Symbol records stored for the repository; extraction coverage depends on the index snapshot and supported parsers.",
        "denominator": None,
    },
    "total_lines": {
        "unit": "lines",
        "definition": "Sum of recorded line_count values on stored file records; zero or missing counts do not establish source completeness.",
        "denominator": None,
    },
    "test_ratio": {
        "unit": "percent",
        "definition": "Test file count divided by source file count, multiplied by 100; this is a file-count ratio, not code coverage.",
        "denominator": "source_files_count (minimum 1 for division)",
    },
    "symbols_per_file": {
        "unit": "symbols per file",
        "definition": "Stored symbol count divided by stored file count and rounded to one decimal place.",
        "denominator": "total_files (minimum 1 for division)",
    },
    "parse_errors_count": {
        "unit": "files",
        "definition": "Stored file records with a non-empty parse_error; failures before file-record creation are excluded.",
        "denominator": "total_files",
    },
    "structural_score": {
        "unit": "points out of 100",
        "definition": "100 minus 12 per detected dependency cycle, 8 per layer violation, and 3 per hotspot, clamped to 0..100; heuristic only, not model accuracy or a security rating.",
        "denominator": None,
    },
    "api_endpoint_count": {
        "unit": "endpoints",
        "definition": "HTTP route declarations extracted from source files readable from the repository checkout at report-generation time; zero can also mean checkout contents were unavailable.",
        "denominator": None,
    },
    "database_table_count": {
        "unit": "tables",
        "definition": "Database entity/table definitions extracted from source files readable from the repository checkout at report-generation time; inferred static declarations are not live database state.",
        "denominator": None,
    },
    "secret_like_config_key_count": {
        "unit": "configuration keys",
        "definition": "Configuration names classified as secret-like by the static configuration extractor; this is not a count of confirmed credential values.",
        "denominator": "total_settings",
    },
}
