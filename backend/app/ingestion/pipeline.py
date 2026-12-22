import asyncio
import base64
import os
import re
import tempfile
from collections import defaultdict
from urllib.parse import urlsplit, urlunsplit
from pathlib import Path
from typing import Optional
from datetime import datetime, timezone
from pydantic import BaseModel
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select, delete

from app.core.config import get_settings
from app.core.logging import get_logger
from app.db.models import RepositoryModel, FileModel, SymbolModel, JobModel
from app.schemas.repository import RepositoryStatus, RepositorySource
from app.schemas.common import StatusEnum
from .discovery import FileDiscovery
from .secrets import SecretScanner
from .normalizer import FileNormalizer
from app.parsers.treesitter import ParserRegistry, SymbolExtractor

logger = get_logger("ingestion.pipeline")


def explain_git_clone_error(detail: str) -> str:
    """Give an actionable indexing failure without exposing Git diagnostics or credentials."""
    lower = detail.casefold()
    if any(phrase in lower for phrase in (
        "authentication failed", "could not read username", "permission denied (publickey)",
        "invalid username or password", "http basic: access denied",
    )):
        return "GitHub denied repository access. Check that the token can read this repository, then retry indexing."
    if "repository not found" in lower or ("not found" in lower and "github" in lower):
        return "GitHub could not find this repository. Check the URL and your access to private repositories."
    if ("remote branch" in lower and "not found" in lower) or "couldn't find remote ref" in lower:
        return "The selected branch was not found. Update the repository branch and retry indexing."
    if any(phrase in lower for phrase in ("timed out", "could not resolve host", "failed to connect")):
        return "GitHub could not be reached. Check network access and retry indexing."
    return "Git could not clone this repository. Check its URL, branch, and access token before retrying."


def sanitize_remote_git_url(raw_url: str) -> tuple[str, str, str]:
    """Return a credential-safe display URL, clone URL, and remote hostname."""
    candidate = raw_url.strip().rstrip("/")
    parts = urlsplit(candidate)
    scheme = parts.scheme.lower()

    if scheme in {"http", "https", "ssh"}:
        try:
            hostname = parts.hostname
            port = parts.port
        except ValueError as exc:
            raise ValueError("Invalid git URL format") from exc
        if not hostname:
            raise ValueError("Invalid git URL format")
        if parts.password is not None or (scheme != "ssh" and parts.username is not None):
            raise ValueError("Repository URLs with embedded credentials are not accepted; use the access token field.")

        host_for_url = f"[{hostname}]" if ":" in hostname else hostname
        if port is not None:
            host_for_url = f"{host_for_url}:{port}"
        if scheme == "ssh" and parts.username is not None:
            username = parts.netloc.rsplit("@", 1)[0]
            if not username:
                raise ValueError("Invalid SSH git URL format")
            netloc = f"{username}@{host_for_url}"
        else:
            netloc = host_for_url
        safe_url = urlunsplit((scheme, netloc, parts.path, "", ""))
    elif candidate.lower().startswith("git@"):
        match = re.fullmatch(r"git@([^:/\s]+):(.+)", candidate, re.IGNORECASE)
        if not match:
            raise ValueError("Invalid git URL format")
        hostname = match.group(1)
        safe_url = candidate
    else:
        raise ValueError("Invalid git URL format")

    clone_url = safe_url
    if hostname.casefold() == "github.com" and not clone_url.lower().endswith(".git"):
        clone_url += ".git"
    return safe_url, clone_url, hostname


class IngestionResult(BaseModel):
    repository_id: str
    total_files: int = 0
    added_files: int = 0
    modified_files: int = 0
    unchanged_files: int = 0
    deleted_files: int = 0
    total_symbols: int = 0
    language_distribution: dict[str, int] = {}
    errors: list[str] = []


class IngestionPipeline:
    def __init__(
        self,
        repository_id: str,
        session: AsyncSession,
        parser_registry: Optional[ParserRegistry] = None,
        secret_scanner: Optional[SecretScanner] = None,
    ):
        self.repository_id = repository_id
        self.session = session
        self.parser_registry = parser_registry or ParserRegistry()
        self.secret_scanner = secret_scanner or SecretScanner()

    async def run(self, job_id: Optional[str] = None) -> IngestionResult:
        logger.info(f"Starting ingestion for repository {self.repository_id}")
        
        # 1. Load repository from database
        repo = await self.session.get(RepositoryModel, self.repository_id)
        if not repo:
            raise ValueError(f"Repository not found: {self.repository_id}")

        job = await self.session.get(JobModel, job_id) if job_id else None
        if job:
            job.status = StatusEnum.RUNNING.value
            job.progress = 0.05
            await self.session.commit()

        result = IngestionResult(repository_id=self.repository_id)

        try:
            repo_path = Path(repo.path) if repo.path else None

            # Clone remotes into a temporary sibling, then publish only if the target is absent.
            if repo.source in [RepositorySource.GIT_URL.value, RepositorySource.GITHUB.value] and repo.url:
                import git
                settings = get_settings()
                target_clone_dir = settings.repos_dir / repo.id
                target_clone_dir.parent.mkdir(parents=True, exist_ok=True)
                valid = target_clone_dir.is_dir() and (target_clone_dir / ".git").exists()
                if target_clone_dir.exists() and not valid:
                    raise ValueError(f"Pre-existing checkout is not a valid Git repository and was preserved: {target_clone_dir}")
                if not valid:
                    raw_url = repo.url.strip().rstrip("/")
                    safe_url, clone_url, safe_host = sanitize_remote_git_url(raw_url)
                    kwargs = {"depth": 1}
                    if repo.branch and repo.branch not in ["main", "master", "default"]:
                        kwargs["branch"] = repo.branch
                    token = repo.access_token or (None if settings.auth_github_public else settings.github_token)
                    env = None
                    if token and safe_host.casefold() == "github.com" and clone_url.startswith("https://"):
                        auth = base64.b64encode(f"x-access-token:{token}".encode()).decode("ascii")
                        env = {**os.environ, "GIT_CONFIG_COUNT": "1",
                               "GIT_CONFIG_KEY_0": "http.https://github.com/.extraheader",
                               "GIT_CONFIG_VALUE_0": f"AUTHORIZATION: basic {auth}"}
                    logger.info("Cloning remote repository %s into temporary staging", safe_url)
                    if job:
                        job.progress = 0.1
                        await self.session.commit()
                    try:
                        with tempfile.TemporaryDirectory(prefix=f".repomind-clone-{repo.id}-",
                                                         dir=target_clone_dir.parent) as tmp:
                            staged = Path(tmp) / "checkout"
                            cloned_repo = await asyncio.to_thread(
                                git.Repo.clone_from, clone_url, str(staged), env=env, **kwargs
                            )
                            cloned_repo.close()
                            try:
                                os.rename(staged, target_clone_dir)
                            except FileExistsError:
                                if not (target_clone_dir.is_dir() and (target_clone_dir / ".git").exists()):
                                    raise ValueError("Checkout appeared during clone publication and was preserved.")
                    except git.exc.GitCommandError as exc:
                        raise ValueError(explain_git_clone_error(str(exc))) from None
                repo_path = target_clone_dir
                repo.path = str(target_clone_dir)
                await self.session.commit()

            if not repo_path or not repo_path.exists():
                raise FileNotFoundError(f"Repository path does not exist: {repo.path or 'No path specified'}")

            # 2. File Discovery
            discovery = FileDiscovery(repo_path)
            discovered_files = discovery.discover_files()
            normalizer = FileNormalizer(repo_path, secret_scanner=self.secret_scanner)

            if job:
                job.progress = 0.2
                await self.session.commit()

            # 3. Query existing FileModel records in DB for incremental indexing
            existing_files_stmt = select(FileModel).where(FileModel.repository_id == self.repository_id)
            db_res = await self.session.execute(existing_files_stmt)
            existing_files_map = {f.path: f for f in db_res.scalars().all()}

            current_paths = {d.path for d in discovered_files}

            # 4. Handle Deleted files
            deleted_paths = set(existing_files_map.keys()) - current_paths
            for del_path in deleted_paths:
                file_to_del = existing_files_map[del_path]
                await self.session.delete(file_to_del)
                result.deleted_files += 1

            if deleted_paths:
                await self.session.flush()

            # 5. Process Discovered Files (Incremental)
            total_discovered = len(discovered_files)
            seen_stable_ids: set[str] = set()
            stable_ids_by_file: dict[str, set[str]] = defaultdict(set)
            next_symbol_suffix: dict[str, int] = {}

            # Pre-load existing symbol stable_ids to avoid uniqueness conflicts
            sym_stmt = select(SymbolModel.file_id, SymbolModel.stable_id).where(
                SymbolModel.repository_id == self.repository_id
            )
            existing_syms = await self.session.execute(sym_stmt)
            for file_id, sid in existing_syms:
                seen_stable_ids.add(sid)
                stable_ids_by_file[file_id].add(sid)

            for idx, discovered in enumerate(discovered_files):
                # Update progress periodically
                if job and total_discovered > 0:
                    job.progress = 0.2 + (0.7 * (idx / total_discovered))

                canonical_path = FileNormalizer.canonicalize_path(discovered.path)
                existing_file = existing_files_map.get(canonical_path)

                # Check if file is unchanged
                if existing_file and existing_file.content_hash == discovered.content_hash:
                    result.unchanged_files += 1
                    continue

                # Normalize file (reads text, handles encoding, detects secrets)
                try:
                    file_record = normalizer.normalize(discovered)
                except Exception as e:
                    err_msg = f"Failed to normalize {canonical_path}: {e}"
                    logger.warning(err_msg)
                    result.errors.append(err_msg)
                    continue

                if existing_file:
                    # Modified file: remove old symbols first
                    await self.session.execute(
                        delete(SymbolModel).where(SymbolModel.file_id == existing_file.id)
                    )
                    seen_stable_ids.difference_update(stable_ids_by_file.pop(existing_file.id, ()))
                    file_model = existing_file
                    file_model.language = file_record.language
                    file_model.file_type = file_record.file_type
                    file_model.content_hash = file_record.content_hash
                    file_model.size_bytes = file_record.size_bytes
                    file_model.encoding = file_record.encoding
                    file_model.line_count = file_record.line_count
                    file_model.indexed_at_commit = file_record.indexed_at_commit
                    file_model.updated_at = datetime.now(timezone.utc)
                    result.modified_files += 1
                else:
                    # New file
                    file_model = FileModel(
                        repository_id=self.repository_id,
                        path=file_record.path,
                        language=file_record.language,
                        file_type=file_record.file_type,
                        content_hash=file_record.content_hash,
                        size_bytes=file_record.size_bytes,
                        encoding=file_record.encoding,
                        line_count=file_record.line_count,
                        indexed_at_commit=file_record.indexed_at_commit,
                    )
                    self.session.add(file_model)
                    result.added_files += 1

                await self.session.flush()

                # 6. Extract Symbols if source code
                if file_record.content and file_record.language and file_record.file_type != "generated":
                    extractor = SymbolExtractor(
                        repo_id=self.repository_id,
                        file_path=file_record.path,
                        parser_registry=self.parser_registry,
                    )
                    try:
                        extracted = extractor.extract(file_record.content, file_record.language)
                        for sym in extracted:
                            stable_id = sym.stable_id or f"{self.repository_id}:{file_record.path}:{sym.language}:{sym.symbol_type}:{sym.qualified_name}"
                            if stable_id in seen_stable_ids:
                                line_id = f"{stable_id}:L{sym.start_line}"
                                stable_id = line_id
                                suffix = next_symbol_suffix.get(line_id, 2)
                                while stable_id in seen_stable_ids:
                                    stable_id = f"{line_id}:{suffix}"
                                    suffix += 1
                                next_symbol_suffix[line_id] = suffix
                            seen_stable_ids.add(stable_id)

                            symbol_model = SymbolModel(
                                repository_id=self.repository_id,
                                file_id=file_model.id,
                                name=sym.name,
                                qualified_name=sym.qualified_name,
                                symbol_type=sym.symbol_type,
                                language=sym.language,
                                start_line=sym.start_line,
                                end_line=sym.end_line,
                                signature=sym.signature,
                                docstring=sym.docstring,
                                stable_id=stable_id,
                            )
                            self.session.add(symbol_model)
                    except Exception as e:
                        parse_err = f"Symbol extraction error in {file_record.path}: {e}"
                        logger.warning(parse_err)
                        file_model.parse_error = parse_err
                        result.errors.append(parse_err)

            await self.session.flush()

            # 7. Aggregate statistics for repository
            files_stmt = select(FileModel).where(FileModel.repository_id == self.repository_id)
            final_files = (await self.session.execute(files_stmt)).scalars().all()
            total_files_count = len(final_files)

            symbols_stmt = select(SymbolModel).where(SymbolModel.repository_id == self.repository_id)
            final_symbols = (await self.session.execute(symbols_stmt)).scalars().all()
            total_symbols_count = len(final_symbols)

            lang_distribution: dict[str, int] = {}
            for f in final_files:
                if f.language:
                    lang_distribution[f.language] = lang_distribution.get(f.language, 0) + 1

            result.total_files = total_files_count
            result.total_symbols = total_symbols_count
            result.language_distribution = lang_distribution

            # 8. Update RepositoryModel
            repo.file_count = total_files_count
            repo.symbol_count = total_symbols_count
            repo.language_distribution = lang_distribution
            repo.last_indexed_commit = normalizer._head_commit
            repo.index_errors = result.errors
            repo.updated_at = datetime.now(timezone.utc)
            if job:
                job.progress = 0.9
            # Publish the inventory before building the knowledge index.
            await self.session.commit()

            # 9. Build Knowledge Graph & Vector Index (Optional: do not fail ingestion on failure)
            try:
                from app.knowledge.index_builder import IndexBuilder
                index_builder = IndexBuilder()
                is_inc = (result.modified_files > 0 or result.added_files > 0) and result.unchanged_files > 0
                await index_builder.build_for_repository(
                    repository_id=self.repository_id,
                    session=self.session,
                    incremental=is_inc,
                )
            except Exception as e:
                logger.warning(f"Knowledge indexing degraded or failed for {self.repository_id}: {e}")
                result.errors.append(f"Knowledge indexing degraded: {e}")
                await self.session.rollback()
                repo = await self.session.get(RepositoryModel, self.repository_id)
                job = await self.session.get(JobModel, job_id) if job_id else None

            # 10. Update JobModel
            repo.status = RepositoryStatus.INDEXED.value
            repo.index_errors = result.errors
            if job:
                job.status = StatusEnum.COMPLETED.value
                job.progress = 1.0
                job.result = result.model_dump()
                job.completed_at = datetime.now(timezone.utc)

            await self.session.commit()
            logger.info(f"Ingestion completed for repository {self.repository_id}: {total_files_count} files, {total_symbols_count} symbols")
            return result

        except Exception as e:
            await self.session.rollback()
            logger.exception(f"Ingestion failed for repository {self.repository_id}")
            err_msg = str(e)
            result.errors.append(err_msg)

            # Mark repo & job failed
            try:
                repo = await self.session.get(RepositoryModel, self.repository_id)
                if repo:
                    repo.status = RepositoryStatus.INDEX_FAILED.value
                    repo.index_errors = [err_msg]
                    repo.updated_at = datetime.now(timezone.utc)

                job = await self.session.get(JobModel, job_id) if job_id else None
                if job:
                    job.status = StatusEnum.FAILED.value
                    job.error = err_msg
                    job.completed_at = datetime.now(timezone.utc)

                await self.session.commit()
            except Exception:
                pass

            return result
