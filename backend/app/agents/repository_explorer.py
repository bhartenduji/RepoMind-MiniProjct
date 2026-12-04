from pathlib import Path
from app.agents.base import BaseAgent, AgentContext, AgentResult
from app.ingestion.discovery import FileDiscovery


class RepositoryExplorerAgent(BaseAgent):
    def __init__(self):
        super().__init__(
            name="repository_explorer",
            description="Finds relevant files, symbols, documentation, and structural layout matching user objectives.",
        )

    async def execute(self, context: AgentContext) -> AgentResult:
        repo_path = Path(context.repo_path) if context.repo_path else None
        findings = []
        evidence = []
        relevant_files = []
        relevant_symbols = []

        if repo_path and repo_path.exists():
            discovery = FileDiscovery(repo_path)
            discovered = discovery.discover_files()

            keywords = [w.lower() for w in context.user_request.split() if len(w) > 3]
            words = {word.rstrip(".").strip("`'\"()[],;:").replace("\\", "/").removeprefix("./").casefold()
                     for word in context.user_request.split()}
            named = {df.path for df in discovered if df.path.casefold() in words
                     or (Path(df.path).suffix and Path(df.path).name.casefold() in words)}

            for df in discovered:
                # Direct match with target files
                if df.path in named or any(tf in df.path for tf in context.target_files):
                    relevant_files.append(df.path)
                    findings.append({
                        "file": df.path,
                        "type": df.file_type,
                        "language": df.language,
                        "reason": "Direct target file match",
                    })
                    continue

                # Keyword match in filename or path
                lower_p = df.path.lower()
                if not named and any(kw in lower_p for kw in keywords):
                    relevant_files.append(df.path)
                    findings.append({
                        "file": df.path,
                        "type": df.file_type,
                        "language": df.language,
                        "reason": "Keyword match in file path",
                    })

            evidence.append({"total_scanned_files": len(discovered), "relevant_files_count": len(relevant_files)})
        else:
            findings.append({"note": "No accessible repository path; operated in abstract context"})

        return AgentResult(
            agent_name=self.name,
            status="success",
            findings=findings,
            evidence_references=evidence,
            data={
                "relevant_files": relevant_files,
                "relevant_symbols": relevant_symbols,
                "target_scope": context.target_files or relevant_files[:5],
            },
            next_recommended_action="analyze_architecture" if relevant_files else "formulate_plan",
        )
