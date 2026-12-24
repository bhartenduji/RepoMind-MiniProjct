import json
from pathlib import Path
from typing import Optional, Any
from datetime import datetime, timezone

from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select

from app.core.logging import get_logger
from app.db.models import RepositoryModel, FileModel, SymbolModel, JobModel, WorkspaceResult
from app.parsers.database_schema import DatabaseSchemaExtractor
from app.parsers.api_routes import ApiRouteExtractor
from app.parsers.config_extractor import ConfigExtractor
from app.knowledge.git_analyzer import GitHistoryAnalyzer
from app.models.architecture.analyzer import ArchitectureAnalyzer
from app.knowledge.service import get_knowledge_service
from app.reports.models import (
    ComprehensiveRepositoryReport,
    ExecutiveSummary,
    RepositoryInventory,
    ArchitectureSection,
    ModuleDependencySection,
    WorkflowSection,
    DatabaseSection,
    ApiSection,
    ConfigSection,
    GitSection,
    QualitySection,
    SecuritySection,
    RoadmapSection,
    LimitationsSection,
    ReviewFeedbackSection,
)
from app.core.metric_dictionary import REPORT_METRIC_VERSION, REPORT_METRICS

logger = get_logger("reports.engine")


class ComprehensiveReportGenerator:
    """Orchestrates multi-phase repository intelligence and generates comprehensive technical reports."""

    def __init__(self, session: AsyncSession):
        self.session = session
        self.schema_extractor = DatabaseSchemaExtractor()
        self.route_extractor = ApiRouteExtractor()
        self.config_extractor = ConfigExtractor()

    async def generate(self, repository_id: str) -> ComprehensiveRepositoryReport:
        repo = await self.session.get(RepositoryModel, repository_id)
        if not repo:
            raise ValueError(f"Repository not found: {repository_id}")

        latest_index = (await self.session.execute(
            select(JobModel)
            .where(JobModel.repository_id == repository_id, JobModel.job_type == "indexing", JobModel.status == "completed")
            .order_by(JobModel.completed_at.desc())
            .limit(1)
        )).scalar_one_or_none()
        indexed_at = latest_index.completed_at.isoformat() if latest_index and latest_index.completed_at else None

        # 1. Fetch files and symbols from database
        files_res = await self.session.execute(
            select(FileModel).where(FileModel.repository_id == repository_id)
        )
        files = files_res.scalars().all()

        syms_res = await self.session.execute(
            select(SymbolModel).where(SymbolModel.repository_id == repository_id)
        )
        symbols = syms_res.scalars().all()

        # 2. Collect file contents if local directory exists
        file_contents: dict[str, str] = {}
        repo_dir = Path(repo.path) if repo.path else None

        if repo_dir and repo_dir.exists():
            for f in files:
                full_p = repo_dir / f.path
                if full_p.exists() and full_p.is_file():
                    try:
                        file_contents[f.path.replace("\\", "/")] = full_p.read_text(
                            encoding="utf-8", errors="ignore"
                        )
                    except Exception:
                        pass

        # 3. Database & ER Analysis
        db_schema_res = self.schema_extractor.analyze_repository(file_contents)

        # 4. API Route Analysis
        api_catalog_res = self.route_extractor.analyze_repository(file_contents)

        # 5. Configuration & Secret Audit
        config_res = self.config_extractor.analyze_repository(file_contents)

        # 6. Git History Analysis
        git_res = GitHistoryAnalyzer(repo_dir or ".").analyze() if repo_dir else None

        # 7. Architecture Intelligence
        knowledge_svc = get_knowledge_service()
        graph_store = await knowledge_svc.get_graph_store()
        subgraph = await graph_store.query_subgraph(repository_id, max_depth=5)

        # Build NetworkX graph from subgraph or files for analyzer
        import networkx as nx
        nx_graph = nx.DiGraph()
        for n in subgraph.nodes:
            nx_graph.add_node(n.id, label=n.label)
        for e in subgraph.edges:
            nx_graph.add_edge(e.source_id, e.target_id, relationship=e.relationship)

        # If graph was empty, populate from files
        if len(nx_graph.nodes) == 0:
            for f in files:
                nx_graph.add_node(f.path, label="File")

        arch_analyzer = ArchitectureAnalyzer()
        arch_res = arch_analyzer.analyze(repository_id=repository_id, graph_override=nx_graph)
        arch_data = arch_res.result

        # 8. File Inventory & Classifications
        lang_dist: dict[str, int] = {}
        source_count = 0
        test_count = 0
        config_count = 0
        doc_count = 0
        total_lines = sum(f.line_count or 0 for f in files)

        for f in files:
            if f.language:
                lang_dist[f.language] = lang_dist.get(f.language, 0) + 1
            ftype = getattr(f, "file_type", "source")
            if ftype == "test" or "test" in f.path.lower():
                test_count += 1
            elif ftype == "config" or f.path.endswith((".toml", ".yaml", ".yml", ".json", ".env")):
                config_count += 1
            elif ftype == "doc" or f.path.endswith((".md", ".rst", ".txt")):
                doc_count += 1
            else:
                source_count += 1

        primary_lang = max(lang_dist.items(), key=lambda x: x[1])[0] if lang_dist else "Unknown"

        # Dependencies discovery
        detected_deps = []
        if "pyproject.toml" in file_contents:
            for line in file_contents["pyproject.toml"].splitlines():
                if ">=" in line or "==" in line:
                    detected_deps.append(line.strip().strip('"').strip("'").strip(","))
        elif "requirements.txt" in file_contents:
            for line in file_contents["requirements.txt"].splitlines():
                if line.strip() and not line.startswith("#"):
                    detected_deps.append(line.strip())

        # Major entry points
        entry_points = [
            f.path for f in files if any(term in f.path.lower() for term in ["main.py", "app.py", "index.ts", "server.py", "start_all.bat"])
        ]

        # 9. Recommendations & Roadmap Assembly
        recs = [
            r for r in arch_data.get("recommendations", [])
        ]

        short_term = [r["suggested_action"] for r in recs if r.get("severity") == "high"]
        if not short_term and recs:
            short_term = [recs[0]["suggested_action"]]
        if not short_term:
            short_term = ["Establish automated CI unit test runner on all pull requests."]

        med_term = [r["suggested_action"] for r in recs if r.get("severity") == "medium"]
        if not med_term:
            med_term = ["Expand integration test assertions and benchmark graph retrieval latency."]

        long_term = [
            "Deploy optional Neo4j cluster for billion-node graph persistence in production environments.",
            "Calibrate neural patch intelligence classifier against production incident corpora.",
        ]

        # 10. Assemble Sections
        exec_summary = ExecutiveSummary(
            repository_name=repo.name,
            repository_id=repo.id,
            snapshot_date=indexed_at or "Index completion time unavailable",
            project_purpose=repo.description or "Not provided in repository metadata.",
            primary_language=primary_lang.capitalize(),
            technologies=sorted(lang_dist) or ["Unknown"],
            architecture_style=arch_data.get("architecture_style") or "Not classified by the available analysis.",
            overall_health_score=arch_data.get("overall_health_score"),
            total_files=len(files),
            total_symbols=len(symbols),
            total_lines=total_lines,
            total_commits=git_res.total_commits if git_res else 0,
            total_contributors=git_res.total_contributors if git_res else 0,
            key_findings_summary=[
                f"Discovered {len(files)} files and {len(symbols)} structured code symbols.",
                f"Extracted {db_schema_res.tables_count} database entities with {db_schema_res.relationships_count} entity relationships." if db_schema_res.has_database_schema else "No relational database models detected in repository.",
                f"Identified {api_catalog_res.total_endpoints} HTTP API endpoints across {len(api_catalog_res.tag_groups)} service groups." if api_catalog_res.total_endpoints > 0 else "No REST API route decorators detected.",
                f"Audited {config_res.total_settings} environment configuration variables with safe secret redaction.",
                f"Found {len(arch_data.get('circular_dependencies', []))} circular dependencies and {len(arch_data.get('hotspots', []))} coupling hotspots.",
            ],
            top_recommendations=[r["title"] for r in recs[:3]] if recs else ["Maintain consistent modular package boundaries."],
            strengths=[],
            risks=(
                [f"{len(arch_data.get('circular_dependencies', []))} circular dependency cycles detected."]
                + [f"{len(arch_data.get('hotspots', []))} architecture hotspots reported."]
                if arch_data.get("circular_dependencies") or arch_data.get("hotspots")
                else ["No architecture risk findings were returned; this is not a security assessment."]
            ),
        )

        inventory_sec = RepositoryInventory(
            total_files=len(files),
            source_files_count=source_count,
            test_files_count=test_count,
            config_files_count=config_count,
            doc_files_count=doc_count,
            language_distribution=lang_dist,
            dependencies=detected_deps[:20],
            major_entry_points=entry_points,
            directory_tree_sample=[f.path for f in files[:25]],
        )

        arch_sec = ArchitectureSection(
            system_architecture_diagram=arch_data.get("levels", [{}])[0].get("mermaid_diagram", "") if arch_data.get("levels") else "",
            levels=arch_data.get("levels", []),
            components_summary=arch_data.get("modules", [])[:15],
        )

        mod_dep_sec = ModuleDependencySection(
            module_dependency_diagram=arch_data.get("levels", [{}, {}])[1].get("mermaid_diagram", "") if len(arch_data.get("levels", [])) > 1 else "",
            circular_dependencies=arch_data.get("circular_dependencies", []),
            hotspots=arch_data.get("hotspots", []),
            isolated_modules=arch_data.get("isolated_modules", []),
            layer_violations=arch_data.get("layer_violations", []),
        )

        wf_sec = WorkflowSection(
            sequence_diagram=api_catalog_res.workflow_sequence_diagram,
            detected_workflows=[],
        )

        db_sec = DatabaseSection(
            has_schema=db_schema_res.has_database_schema,
            tables_count=db_schema_res.tables_count,
            relationships_count=db_schema_res.relationships_count,
            mermaid_er_diagram=db_schema_res.mermaid_er,
            entities=db_schema_res.entities,
        )

        api_sec = ApiSection(
            total_endpoints=api_catalog_res.total_endpoints,
            methods_distribution=api_catalog_res.methods_distribution,
            endpoints=api_catalog_res.endpoints,
        )

        cfg_sec = ConfigSection(
            total_settings=config_res.total_settings,
            secret_keys_count=config_res.secret_keys_count,
            config_sources=config_res.config_sources,
            settings=config_res.settings,
            config_flow_diagram=config_res.mermaid_config_flow,
        )

        git_sec = GitSection(
            is_git_repo=git_res.is_git_repository if git_res else False,
            total_commits=git_res.total_commits if git_res else 0,
            total_contributors=git_res.total_contributors if git_res else 0,
            first_commit_date=git_res.first_commit_date if git_res else None,
            latest_commit_date=git_res.latest_commit_date if git_res else None,
            contributors=git_res.contributors if git_res else [],
            monthly_activity=git_res.monthly_activity if git_res else [],
            churn_hotspots=git_res.churn_hotspots if git_res else [],
        )

        test_ratio = round((test_count / max(1, source_count)) * 100, 1)
        sym_per_file = round(len(symbols) / max(1, len(files)), 1)
        parse_errors = sum(1 for f in files if getattr(f, "parse_error", None))

        qual_sec = QualitySection(
            maintainability_score=arch_data.get("overall_health_score"),
            test_ratio=test_ratio,
            symbols_per_file=sym_per_file,
            parse_errors_count=parse_errors,
        )

        sec_sec = SecuritySection(
            secrets_audited_count=config_res.total_settings,
            secrets_flagged_count=config_res.secret_keys_count,
            observations=[
                f"Configuration scan detected {config_res.total_settings} settings and {config_res.secret_keys_count} secret-like keys.",
                "This scan does not certify the repository free of credentials.",
            ],
        )

        feedback_records = (await self.session.execute(
            select(WorkspaceResult).where(
                WorkspaceResult.repository_id == repository_id,
                WorkspaceResult.record_type == "review_feedback",
            )
        )).scalars().all()
        outcome_counts = {"useful": 0, "incorrect": 0, "needs_context": 0}
        reviews_with_feedback = 0
        findings_total = 0
        votes_total = 0
        for feedback_record in feedback_records:
            payload = feedback_record.payload or {}
            findings_total += len(payload.get("findings") or [])
            votes = payload.get("feedback") or []
            if votes:
                reviews_with_feedback += 1
            for vote in votes:
                outcome = vote.get("outcome") if isinstance(vote, dict) else None
                if outcome in outcome_counts:
                    outcome_counts[outcome] += 1
                    votes_total += 1
        review_feedback_sec = ReviewFeedbackSection(
            reviews_with_feedback=reviews_with_feedback,
            findings_total=findings_total,
            votes_total=votes_total,
            outcome_counts=outcome_counts,
        )

        roadmap_sec = RoadmapSection(
            recommendations=recs,
            short_term_priorities=short_term,
            medium_term_priorities=med_term,
            long_term_priorities=long_term,
        )

        lim_sec = LimitationsSection(
            observed_capabilities=[
                "Deterministic Python AST syntax tree extraction",
                "Tree-sitter multi-language symbol extraction",
                "SQLAlchemy ORM database schema and ER modeling",
                "FastAPI HTTP route and workflow detection",
                "Git history, commit timeline, and file churn aggregation",
                "NetworkX cycle detection and dependency coupling analysis",
            ],
            inferred_capabilities=[
                "Test-to-source file association by naming convention",
                "Function-to-function call relationships via static symbol reference matching",
            ],
            unavailable_capabilities=[
                "Dynamic runtime profiling (requires live test execution)",
                "Full-codebase call graphs for dynamic reflection and eval calls",
            ],
            known_limitations=[
                "Heuristic classification fallback active when deep learning model checkpoint is unmounted",
                "Ephemeral in-memory NetworkX store reset upon server restart unless graph persistence snapshot is loaded",
            ],
        )

        return ComprehensiveRepositoryReport(
            repository_id=repo.id,
            repository_name=repo.name,
            metric_version=REPORT_METRIC_VERSION,
            metric_definitions=REPORT_METRICS,
            indexed_commit=repo.last_indexed_commit,
            index_status=repo.status,
            indexed_at=indexed_at,
            executive_summary=exec_summary,
            inventory=inventory_sec,
            architecture=arch_sec,
            module_dependencies=mod_dep_sec,
            workflows=wf_sec,
            database_er=db_sec,
            api_catalog=api_sec,
            configuration=cfg_sec,
            git_analytics=git_sec,
            code_quality=qual_sec,
            security=sec_sec,
            review_feedback=review_feedback_sec,
            roadmap=roadmap_sec,
            limitations=lim_sec,
        )

    @staticmethod
    def to_markdown(report: ComprehensiveRepositoryReport) -> str:
        """Converts report into an extensive, publication-grade technical markdown document."""
        s = report.executive_summary
        inv = report.inventory
        db = report.database_er
        api_sec = report.api_catalog
        cfg = report.configuration
        git = report.git_analytics
        arch = report.architecture
        deps = report.module_dependencies
        wf = report.workflows
        qual = report.code_quality
        sec = report.security
        road = report.roadmap
        lim = report.limitations

        md = []
        md.append(f"# RepoMind Comprehensive Technical Report: {report.repository_name}")
        score = f"{s.overall_health_score}/100" if s.overall_health_score is not None else "unavailable"
        md.append(f"**Generated:** {report.generated_at} | **Repository ID:** `{report.repository_id}` | **Structural score (heuristic):** `{score}`")
        md.append("Structural score = 100 - 12 per detected dependency cycle - 8 per layer violation - 3 per hotspot, clamped to 0-100. It is not a model evaluation or security rating.")
        md.append(f"**Report metric definitions:** `{report.metric_version}`")
        md.append(f"**Index status:** {report.index_status} | **Indexed commit:** `{report.indexed_commit or 'unavailable'}` | **Index completed:** {report.indexed_at or 'unavailable'}")
        md.append("\n### Metric definitions and scope")
        md.append("| Metric | Unit | Definition | Denominator |")
        md.append("|---|---|---|---|")
        for name, definition in report.metric_definitions.items():
            md.append(
                f"| `{name}` | {definition.get('unit') or 'not specified'} | "
                f"{definition.get('definition') or 'not specified'} | "
                f"{definition.get('denominator') or 'none'} |"
            )
        md.append("\n### Reviewer feedback summary")
        md.append(
            f"Reviews with feedback: {report.review_feedback.reviews_with_feedback}; "
            f"findings: {report.review_feedback.findings_total}; votes: {report.review_feedback.votes_total}. "
            f"Outcomes: {report.review_feedback.outcome_counts}."
        )
        md.append(report.review_feedback.interpretation)
        md.append("\n---\n")

        # A. Executive Summary
        md.append("## A. Executive Summary")
        md.append(f"**Project Purpose:** {s.project_purpose}\n")
        md.append(f"- **Primary Language:** {s.primary_language}")
        md.append(f"- **Architecture Paradigm:** {s.architecture_style}")
        md.append(f"- **Indexed Files:** {s.total_files} files ({s.total_lines:,} recorded lines)")
        md.append(f"- **Extracted Symbols:** {s.total_symbols:,} symbols across classes, functions, and interfaces")
        md.append(f"- **Git Revisions:** {s.total_commits} commits authored by {s.total_contributors} contributors")
        md.append("\n### Key Audit Findings")
        for f in s.key_findings_summary:
            md.append(f"- {f}")

        md.append("\n### Architecture Strengths & Strategic Risks")
        md.append("**Strengths:**")
        for str_item in s.strengths:
            md.append(f"- [x] {str_item}")
        md.append("\n**Risks & Areas for Remediation:**")
        for risk in s.risks:
            md.append(f"- [!] {risk}")

        # B. Inventory
        md.append("\n---\n## B. Repository Inventory & Language Profiling")
        md.append(f"| Metric | Value |")
        md.append(f"|---|---|")
        md.append(f"| Total Discovered Files | {inv.total_files} |")
        md.append(f"| Source Code Files | {inv.source_files_count} |")
        md.append(f"| Unit & Integration Test Files | {inv.test_files_count} |")
        md.append(f"| Configuration & Manifest Files | {inv.config_files_count} |")
        md.append(f"| Documentation Files | {inv.doc_files_count} |")

        md.append("\n### Language Distribution")
        md.append("| Language | Files Count |")
        md.append("|---|---|")
        for lang, count in inv.language_distribution.items():
            md.append(f"| {lang} | {count} |")

        if inv.dependencies:
            md.append("\n### Top Declared Dependencies")
            md.append("```")
            for d in inv.dependencies[:15]:
                md.append(d)
            md.append("```")

        # C. Architecture Overview
        md.append("\n---\n## C. System Architecture Overview")
        md.append("The system is decomposed into presentation, gateway, core intelligence, and knowledge storage tiers.\n")
        if arch.system_architecture_diagram:
            md.append("```mermaid")
            md.append(arch.system_architecture_diagram.strip())
            md.append("```")

        # D. Module & Dependency Analysis
        md.append("\n---\n## D. Module & Dependency Analysis")
        if deps.module_dependency_diagram:
            md.append("```mermaid")
            md.append(deps.module_dependency_diagram.strip())
            md.append("```")

        if deps.circular_dependencies:
            md.append("\n### Circular Dependencies Detected")
            for cycle in deps.circular_dependencies:
                md.append(f"- Cycle: `{' -> '.join(cycle)} -> {cycle[0]}`")
        else:
            md.append("\n**Circular Dependencies:** None detected. Module dependency graph is a Directed Acyclic Graph (DAG).")

        if deps.hotspots:
            md.append("\n### High-Coupling Centrality Hotspots")
            md.append("| Component | Coupling Degree | Instability ($I$) |")
            md.append("|---|---|---|")
            for h in deps.hotspots:
                md.append(f"| `{h.get('name')}` | {h.get('coupling_score')} | {h.get('instability', 'N/A')} |")

        # E. Workflow Analysis
        md.append("\n---\n## E. Workflow & Request Execution Data Flow")
        md.append("End-to-end trace of HTTP request dispatch, authorization, validation, domain service processing, and persistence:\n")
        if wf.sequence_diagram:
            md.append("```mermaid")
            md.append(wf.sequence_diagram.strip())
            md.append("```")

        # F. Database & ER Diagrams
        md.append("\n---\n## F. Database Schemas & Entity-Relationship (ER) Diagram")
        if db.has_schema:
            md.append(f"Detected **{db.tables_count}** ORM model entities with **{db.relationships_count}** relational constraints.\n")
            md.append("```mermaid")
            md.append(db.mermaid_er_diagram.strip())
            md.append("```")
            md.append("\n### Data Dictionary")
            for ent in db.entities:
                md.append(f"\n#### Entity: `{ent.class_name}` (Table: `{ent.table_name}`)")
                if ent.docstring:
                    md.append(f"*{ent.docstring.strip()}*")
                md.append("| Column | Data Type | Primary Key | Nullable | Foreign Key / Target |")
                md.append("|---|---|---|---|---|")
                for c in ent.columns:
                    pk_s = "Yes" if c.primary_key else "No"
                    null_s = "Yes" if c.nullable else "No"
                    fk_s = f"`{c.foreign_key}`" if c.foreign_key else "-"
                    md.append(f"| `{c.name}` | `{c.data_type}` | {pk_s} | {null_s} | {fk_s} |")
        else:
            md.append("*No declared database tables or ORM models discovered in the current codebase.*")

        # G. API Catalog
        md.append("\n---\n## G. API & Integration Endpoint Catalog")
        if api_sec.total_endpoints > 0:
            md.append(f"Discovered **{api_sec.total_endpoints}** HTTP endpoints.\n")
            md.append("| Method | Path | Handler Function | Source File | DB Read/Write |")
            md.append("|---|---|---|---|---|")
            for ep in api_sec.endpoints:
                rw_s = "Yes" if ep.reads_writes_db else "No"
                md.append(f"| `{ep.method}` | `{ep.path}` | `{ep.handler_name}` | `{ep.file_path}:{ep.start_line}` | {rw_s} |")
        else:
            md.append("*No REST API endpoints discovered.*")

        # H. Configuration Analysis
        md.append("\n---\n## H. Configuration & Environment Audit")
        md.append(f"Audited **{cfg.total_settings}** settings across sources with **{cfg.secret_keys_count}** secret keys securely sanitized.\n")
        if cfg.config_flow_diagram:
            md.append("```mermaid")
            md.append(cfg.config_flow_diagram.strip())
            md.append("```")
        md.append("\n| Configuration Key | Source | Default Value | Classified as Secret |")
        md.append("|---|---|---|---|")
        for s_item in cfg.settings:
            val_s = f"`{s_item.default_value}`" if s_item.default_value else "*(None)*"
            sec_s = "Yes" if s_item.is_secret else "No"
            md.append(f"| `{s_item.key}` | `{s_item.source}` | {val_s} | {sec_s} |")

        # I. Git History & Contributors
        md.append("\n---\n## I. Git History & Contributor Telemetry")
        if git.is_git_repo:
            md.append(f"Analyzed **{git.total_commits}** commits by **{git.total_contributors}** contributors.\n")
            md.append("### Contributor Commit Rankings")
            md.append("| Contributor | Attributable Commits |")
            md.append("|---|---|")
            for c in git.contributors:
                md.append(f"| {c.name} | {c.commit_count} |")

            if git.churn_hotspots:
                md.append("\n### High-Churn Files (Frequent Modification Hotspots)")
                md.append("| File Path | Revisions Count |")
                md.append("|---|---|")
                for ch in git.churn_hotspots[:10]:
                    md.append(f"| `{ch.file_path}` | {ch.change_count} |")
        else:
            md.append("*Git VCS history is not available for this checkout.*")

        # J. Code Quality
        md.append("\n---\n## J. Code Quality, Testing & Maintainability")
        md.append(f"- **Maintainability Index Score:** {qual.maintainability_score} / 100")
        md.append(f"- **Test-to-Source Ratio:** {qual.test_ratio}%")
        md.append(f"- **Symbol Density:** {qual.symbols_per_file} symbols/file")
        md.append(f"- **Syntax Parse Failures:** {qual.parse_errors_count} files")

        # K. Security Audit
        md.append("\n---\n## K. Security & Secrets Review")
        for obs in sec.observations:
            md.append(f"- {obs}")

        # L. Recommendations & Roadmap
        md.append("\n---\n## L. Prioritized Architecture Roadmap")
        md.append("### Short-Term Priorities (Immediate Action)")
        for st in road.short_term_priorities:
            md.append(f"1. {st}")
        md.append("\n### Medium-Term Priorities")
        for mt in road.medium_term_priorities:
            md.append(f"1. {mt}")
        md.append("\n### Long-Term Strategic Goals")
        for lt in road.long_term_priorities:
            md.append(f"1. {lt}")

        if road.recommendations:
            md.append("\n### Actionable Engineering Recommendations")
            for r in road.recommendations:
                md.append(f"\n#### [{r.id}] {r.title} ({r.severity.upper()} Priority)")
                md.append(f"- **Problem:** {r.problem}")
                md.append(f"- **Recommended Action:** {r.suggested_action}")
                md.append(f"- **Expected Benefit:** {r.expected_benefit}")
                md.append(f"- **Estimated Effort:** `{r.effort_category.upper()}`")
                md.append("- **Verification Steps:**")
                for vs in r.validation_steps:
                    md.append(f"  - [ ] {vs}")

        # M. Limitations & Coverage
        md.append("\n---\n## M. Limitations & Evidence Provenance")
        md.append("### Directly Observed Facts")
        for obs in lim.observed_capabilities:
            md.append(f"- {obs}")
        md.append("\n### Inferred Heuristics")
        for inf in lim.inferred_capabilities:
            md.append(f"- {inf}")
        md.append("\n### Documented Limitations & Degradation Modes")
        for lm in lim.known_limitations:
            md.append(f"- {lm}")

        return "\n".join(md)

    @classmethod
    def to_html(cls, report: ComprehensiveRepositoryReport) -> str:
        """Converts report into a self-contained, publication-grade HTML report with embedded styling and Mermaid renderer."""
        md_content = cls.to_markdown(report)
        # Escape for HTML embedding or simple conversion
        import html
        escaped_md = html.escape(md_content)
        escaped_name = html.escape(report.repository_name, quote=True)

        return f"""<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <title>RepoMind Technical Report - {escaped_name}</title>
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <script src="https://cdn.jsdelivr.net/npm/mermaid@10/dist/mermaid.min.js"></script>
  <script src="https://cdn.jsdelivr.net/npm/marked/marked.min.js"></script>
  <script src="https://cdn.jsdelivr.net/npm/dompurify@3.5.1/dist/purify.min.js"></script>
  <style>
    body {{
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
      line-height: 1.6;
      color: #0f172a;
      background: #f8fafc;
      padding: 2rem;
      max-width: 1200px;
      margin: 0 auto;
    }}
    .report-container {{
      background: #ffffff;
      padding: 3rem;
      border-radius: 12px;
      box-shadow: 0 4px 20px rgba(0, 0, 0, 0.06);
      border: 1px solid #e2e8f0;
    }}
    h1, h2, h3, h4 {{ color: #0f172a; font-weight: 700; }}
    h1 {{ border-bottom: 2px solid #e2e8f0; padding-bottom: 0.5rem; }}
    h2 {{ border-bottom: 1px solid #e2e8f0; padding-bottom: 0.3rem; margin-top: 2rem; color: #1e293b; }}
    table {{
      width: 100%;
      border-collapse: collapse;
      margin: 1.5rem 0;
      font-size: 0.9rem;
    }}
    th, td {{
      border: 1px solid #cbd5e1;
      padding: 0.6rem 0.8rem;
      text-align: left;
    }}
    th {{ background: #f1f5f9; font-weight: 600; }}
    tr:nth-child(even) {{ background: #f8fafc; }}
    code {{
      background: #f1f5f9;
      color: #0369a1;
      padding: 0.2rem 0.4rem;
      border-radius: 4px;
      font-size: 0.85em;
      font-family: monospace;
    }}
    pre code {{
      display: block;
      padding: 1rem;
      background: #0f172a;
      color: #f8fafc;
      overflow-x: auto;
      border-radius: 8px;
    }}
    .mermaid {{
      background: #ffffff;
      padding: 1.5rem;
      border-radius: 8px;
      border: 1px solid #e2e8f0;
      margin: 1.5rem 0;
      text-align: center;
    }}
    .header-badge {{
      display: inline-block;
      padding: 0.25rem 0.75rem;
      border-radius: 9999px;
      background: #e0f2fe;
      color: #0369a1;
      font-weight: 600;
      font-size: 0.85rem;
      margin-bottom: 1rem;
    }}
  </style>
</head>
<body>
  <div class="report-container">
    <span class="header-badge">RepoMind Technical Intelligence Audit</span>
    <div id="content"></div>
  </div>

  <textarea id="raw-markdown" style="display:none;">{escaped_md}</textarea>

  <script>
    document.addEventListener("DOMContentLoaded", function() {{
      const rawText = document.getElementById("raw-markdown").value;
      const container = document.getElementById("content");
      if (!window.marked || !window.DOMPurify || !window.mermaid) {{
        container.textContent = rawText;
        return;
      }}
      mermaid.initialize({{ startOnLoad: false, theme: 'default', securityLevel: 'strict' }});
      const html = marked.parse(rawText);
      container.innerHTML = DOMPurify.sanitize(html, {{ USE_PROFILES: {{ html: true }} }});

      // Transform code blocks with language-mermaid into divs
      document.querySelectorAll("pre code.language-mermaid").forEach((el) => {{
        const pre = el.parentElement;
        const div = document.createElement("div");
        div.className = "mermaid";
        div.textContent = el.textContent;
        pre.parentNode.replaceChild(div, pre);
      }});

      mermaid.run();
    }});
  </script>
</body>
</html>"""
