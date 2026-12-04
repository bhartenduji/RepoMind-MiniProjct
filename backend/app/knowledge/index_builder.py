from pathlib import Path
from typing import Optional, Any
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select

from app.core.logging import get_logger
from app.db.models import RepositoryModel, FileModel, SymbolModel
from app.knowledge.service import KnowledgeService, get_knowledge_service
from app.knowledge.vector.faiss_store import VectorRecord

logger = get_logger("knowledge.index_builder")


class IndexBuilder:
    """Builds and maintains graph and vector representations of repository codebases."""

    def __init__(self, knowledge_service: Optional[KnowledgeService] = None):
        self.service = knowledge_service or get_knowledge_service()

    async def build_for_repository(
        self,
        repository_id: str,
        session: AsyncSession,
        changed_file_ids: Optional[set[str]] = None,
        incremental: bool = False,
    ) -> dict[str, Any]:
        """Main indexing entry point called after parser/normalizer pipeline."""
        logger.info(f"Building knowledge indices for repository {repository_id} (incremental={incremental})")

        # 1. Load repository from database
        repo = await session.get(RepositoryModel, repository_id)
        if not repo:
            raise ValueError(f"Repository {repository_id} not found in database")

        # 2. Query files and symbols
        files_stmt = select(FileModel).where(FileModel.repository_id == repository_id)
        files = (await session.execute(files_stmt)).scalars().all()

        symbols_stmt = select(SymbolModel).where(SymbolModel.repository_id == repository_id)
        symbols = (await session.execute(symbols_stmt)).scalars().all()

        graph_builder = await self.service.get_graph_builder()
        vector_store = await self.service.get_vector_store()
        embedding_service = await self.service.get_embedding_service()

        # Load file contents from disk if repository path exists
        repo_root = Path(repo.path).resolve() if repo.path else None
        file_contents: dict[str, str] = {}
        if repo_root and repo_root.exists():
            for f in files:
                if f.file_type in {"generated", "binary"}:
                    continue
                try:
                    f_full = (repo_root / f.path).resolve()
                    if f_full.is_relative_to(repo_root) and f_full.is_file():
                        file_contents[f.path] = f_full.read_text(encoding="utf-8", errors="ignore")
                except Exception as e:
                    logger.debug(f"Could not read content for {f.path}: {e}")

        # 3. Graph Construction
        if not incremental:
            # Full rebuild of graph
            await graph_builder.store.delete_nodes_by_property("Repository", "id", repository_id)
            await graph_builder.store.delete_nodes_by_property("", "repository_id", repository_id)
            graph_stats = await graph_builder.build_graph_for_repository(
                repository_id=repository_id,
                repo_name=repo.name,
                files=files,
                symbols=symbols,
                file_contents=file_contents,
            )
        else:
            # Incremental graph update for changed files
            target_files = [f for f in files if f.id in changed_file_ids] if changed_file_ids else files
            target_file_ids = {f.id for f in target_files}
            target_symbols = [s for s in symbols if s.file_id in target_file_ids]

            for f in target_files:
                f_syms = [s for s in target_symbols if s.file_id == f.id]
                await graph_builder.update_file(
                    repository_id=repository_id,
                    file=f,
                    symbols=f_syms,
                    file_content=file_contents.get(f.path),
                )
            graph_stats = {"incremental_files_updated": len(target_files)}

        # 4. Vector Records Construction (Semantic Chunking)
        if not incremental:
            await vector_store.delete_by_repository(repository_id)

        target_files_for_vectors = (
            [f for f in files if f.id in changed_file_ids]
            if (incremental and changed_file_ids)
            else files
        )

        vector_records: list[VectorRecord] = []
        texts_to_embed: list[str] = []

        # Map file_id -> FileModel
        file_id_map = {f.id: f for f in files}

        for f in target_files_for_vectors:
            if f.file_type in {"generated", "binary"}:
                continue
            f_content = file_contents.get(f.path)
            f_lines = f_content.splitlines() if f_content else []

            # Documentation files: chunk by markdown sections or paragraphs
            if getattr(f, "file_type", "") == "doc" or f.path.lower().endswith((".md", ".rst", ".txt")):
                if f_content:
                    chunks = self._chunk_documentation(f_content, f.path)
                    for c_idx, (chunk_text, s_line, e_line) in enumerate(chunks):
                        rec_id = f"{repository_id}:{f.path}:doc:{c_idx}"
                        vector_records.append(
                            VectorRecord(
                                id=rec_id,
                                repository_id=repository_id,
                                content=chunk_text,
                                content_type="documentation",
                                metadata={
                                    "file_path": f.path,
                                    "start_line": s_line,
                                    "end_line": e_line,
                                    "language": f.language or "markdown",
                                },
                            )
                        )
                        texts_to_embed.append(chunk_text)

            # Code files: chunk by symbol boundaries (functions, classes, methods)
            f_symbols = [s for s in symbols if s.file_id == f.id]
            for s in f_symbols:
                stype = getattr(s, "symbol_type", "")
                if stype in ("function", "method", "class"):
                    # Extract code slice
                    body_text = ""
                    if f_lines and s.start_line <= len(f_lines):
                        s_idx = max(0, s.start_line - 1)
                        e_idx = min(len(f_lines), s.end_line)
                        body_text = "\n".join(f_lines[s_idx:e_idx])

                    # Build content summary: signature + docstring + snippet
                    header = s.signature or f"{stype} {s.name}"
                    doc = f"\nDocstring: {s.docstring}" if s.docstring else ""
                    content_text = f"{header}{doc}\n{body_text}".strip()

                    rec_id = f"{s.stable_id}:chunk"
                    vector_records.append(
                        VectorRecord(
                            id=rec_id,
                            repository_id=repository_id,
                            content=content_text,
                            content_type="source_code",
                            metadata={
                                "file_path": f.path,
                                "symbol_name": s.name,
                                "qualified_name": s.qualified_name,
                                "symbol_type": stype,
                                "start_line": s.start_line,
                                "end_line": s.end_line,
                                "language": s.language,
                                "stable_id": s.stable_id,
                            },
                        )
                    )
                    texts_to_embed.append(content_text)

                    # If docstring is substantial, index docstring separately for pure semantic match
                    if s.docstring and len(s.docstring.strip()) >= 20:
                        doc_rec_id = f"{s.stable_id}:docstring"
                        vector_records.append(
                            VectorRecord(
                                id=doc_rec_id,
                                repository_id=repository_id,
                                content=s.docstring.strip(),
                                content_type="docstring",
                                metadata={
                                    "file_path": f.path,
                                    "symbol_name": s.name,
                                    "qualified_name": s.qualified_name,
                                    "symbol_type": stype,
                                    "start_line": s.start_line,
                                    "end_line": s.end_line,
                                    "language": s.language,
                                    "stable_id": s.stable_id,
                                },
                            )
                        )
                        texts_to_embed.append(s.docstring.strip())

        # 5. Generate embeddings in batch and store
        if texts_to_embed:
            logger.info(f"Generating embeddings for {len(texts_to_embed)} code chunks...")
            embeddings = await embedding_service.embed_batch(texts_to_embed)
            for rec, emb in zip(vector_records, embeddings):
                rec.embedding = emb

            await vector_store.add_records(vector_records)
            await vector_store.save()

        logger.info(f"Indexed repository {repository_id}: {len(vector_records)} vector records, graph updated")

        return {
            "repository_id": repository_id,
            "vector_records_indexed": len(vector_records),
            "graph_stats": graph_stats,
        }

    def _chunk_documentation(
        self, text: str, file_path: str, max_chunk_chars: int = 1000
    ) -> list[tuple[str, int, int]]:
        """Intelligently chunks documentation text by headers or double newlines."""
        lines = text.splitlines()
        chunks: list[tuple[str, int, int]] = []

        current_chunk: list[str] = []
        start_line = 1
        current_len = 0

        for idx, line in enumerate(lines, start=1):
            is_header = line.strip().startswith(("#", "==", "--"))
            if (is_header or current_len >= max_chunk_chars) and current_chunk:
                chunk_str = "\n".join(current_chunk).strip()
                if chunk_str:
                    chunks.append((chunk_str, start_line, idx - 1))
                current_chunk = [line]
                start_line = idx
                current_len = len(line)
            else:
                current_chunk.append(line)
                current_len += len(line) + 1

        if current_chunk:
            chunk_str = "\n".join(current_chunk).strip()
            if chunk_str:
                chunks.append((chunk_str, start_line, len(lines)))

        return chunks
