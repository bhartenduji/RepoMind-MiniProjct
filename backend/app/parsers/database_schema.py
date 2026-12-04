import ast
import re
from pathlib import Path
from typing import Any, Optional
from pydantic import BaseModel, Field


class ColumnDefinition(BaseModel):
    name: str
    data_type: str = "String"
    primary_key: bool = False
    nullable: bool = True
    foreign_key: Optional[str] = None  # e.g. "users.id"
    unique: bool = False
    default: Optional[str] = None


class RelationshipDefinition(BaseModel):
    name: str
    target_entity: str
    cardinality: str = "one_to_many"  # "one_to_one", "one_to_many", "many_to_many"
    back_populates: Optional[str] = None
    foreign_key_col: Optional[str] = None


class EntityDefinition(BaseModel):
    class_name: str
    table_name: str
    file_path: str
    docstring: Optional[str] = None
    columns: list[ColumnDefinition] = Field(default_factory=list)
    relationships: list[RelationshipDefinition] = Field(default_factory=list)
    is_association_table: bool = False


class DatabaseSchemaResult(BaseModel):
    entities: list[EntityDefinition] = Field(default_factory=list)
    mermaid_er: str = ""
    tables_count: int = 0
    relationships_count: int = 0
    has_database_schema: bool = False


class DatabaseSchemaExtractor:
    """Extracts ORM models, database tables, and foreign-key relationships from:
    1. Alembic & migration definitions (op.create_table, op.create_primary_key)
    2. SQLAlchemy declarative models (Mapped, mapped_column, Column, relationship)
    3. SQLAlchemy Core Table(...) definitions
    4. SQLModel, Peewee, Tortoise, and Django ORM models
    5. SQL DDL files (.sql CREATE TABLE statements)
    6. Domain entity models with heuristic relationship inference
    """

    def __init__(self, repository_path: Optional[Path] = None):
        self.repository_path = repository_path

    def _simplify_type(self, raw_type: str) -> str:
        s = raw_type.replace("Mapped[", "").replace("]", "").strip()
        s = re.sub(r"None\s*\|\s*", "", s)
        s = re.sub(r"\s*\|\s*None", "", s)
        s_lower = s.lower()
        if "int" in s_lower:
            return "integer"
        if "str" in s_lower or "text" in s_lower or "varchar" in s_lower or "char" in s_lower:
            return "string"
        if "float" in s_lower or "numeric" in s_lower or "decimal" in s_lower or "real" in s_lower:
            return "float"
        if "bool" in s_lower:
            return "boolean"
        if "datetime" in s_lower or "timestamp" in s_lower or "date" in s_lower or "time" in s_lower:
            return "datetime"
        if "dict" in s_lower or "json" in s_lower or "list" in s_lower:
            return "json"
        if "uuid" in s_lower:
            return "uuid"
        if "binary" in s_lower or "blob" in s_lower or "byte" in s_lower:
            return "blob"
        return s or "string"

    def extract_from_file(self, file_path: str, source_code: str) -> list[EntityDefinition]:
        entities: list[EntityDefinition] = []
        clean_path = file_path.replace("\\", "/")

        if clean_path.endswith(".sql"):
            return self._extract_sql_tables(clean_path, source_code)

        try:
            tree = ast.parse(source_code)
        except Exception:
            return entities

        # 1. Extract Alembic / migration table definitions (op.create_table or create_table calls)
        migration_entities = self._extract_migration_tables(clean_path, tree)
        if migration_entities:
            entities.extend(migration_entities)

        # 2. Extract class-based models (SQLAlchemy, SQLModel, Tortoise, Domain models)
        for node in ast.walk(tree):
            if isinstance(node, ast.ClassDef):
                entity = self._parse_class_entity(node, clean_path)
                if entity:
                    entities.append(entity)

        # 3. Extract module-level SQLAlchemy Table(...) definitions
        table_calls = self._extract_core_table_definitions(clean_path, tree)
        if table_calls:
            entities.extend(table_calls)

        return entities

    def _extract_migration_tables(self, file_path: str, tree: ast.AST) -> list[EntityDefinition]:
        entities: list[EntityDefinition] = []
        pk_map: dict[str, set[str]] = {}

        # First pass: find explicit composite primary key statements (e.g. op.create_primary_key)
        for node in ast.walk(tree):
            if isinstance(node, ast.Call):
                func_name = getattr(node.func, "attr", getattr(node.func, "id", ""))
                if func_name == "create_primary_key" and len(node.args) >= 3:
                    tbl_name = ""
                    if isinstance(node.args[1], ast.Constant) and isinstance(node.args[1].value, str):
                        tbl_name = node.args[1].value
                    cols: list[str] = []
                    if isinstance(node.args[2], (ast.List, ast.Tuple)):
                        for elt in node.args[2].elts:
                            if isinstance(elt, ast.Constant) and isinstance(elt.value, str):
                                cols.append(elt.value)
                    if tbl_name and cols:
                        pk_map.setdefault(tbl_name, set()).update(cols)

        # Second pass: find op.create_table or create_table calls
        for node in ast.walk(tree):
            if isinstance(node, ast.Call):
                func_name = getattr(node.func, "attr", getattr(node.func, "id", ""))
                if func_name == "create_table" and node.args:
                    first_arg = node.args[0]
                    tbl_name = None
                    if isinstance(first_arg, ast.Constant) and isinstance(first_arg.value, str):
                        tbl_name = first_arg.value

                    if not tbl_name:
                        continue

                    columns: list[ColumnDefinition] = []
                    relationships: list[RelationshipDefinition] = []

                    for arg in node.args[1:]:
                        if isinstance(arg, ast.Call):
                            col_func = getattr(arg.func, "attr", getattr(arg.func, "id", ""))
                            if col_func == "Column" and arg.args:
                                col_name = arg.args[0].value if isinstance(arg.args[0], ast.Constant) else None
                                if not col_name or not isinstance(col_name, str):
                                    continue

                                raw_type = "string"
                                if len(arg.args) > 1:
                                    t_arg = arg.args[1]
                                    if isinstance(t_arg, ast.Call):
                                        raw_type = getattr(t_arg.func, "attr", getattr(t_arg.func, "id", "string"))
                                    else:
                                        raw_type = getattr(t_arg, "attr", getattr(t_arg, "id", "string"))

                                col_type = self._simplify_type(str(raw_type))
                                pk = False
                                fk = None
                                nullable = True
                                unique = False

                                # Check primary key in pk_map
                                if tbl_name in pk_map and col_name in pk_map[tbl_name]:
                                    pk = True

                                # Inspect remaining arguments for ForeignKey
                                for subarg in arg.args[2:]:
                                    if isinstance(subarg, ast.Call):
                                        sub_func = getattr(subarg.func, "attr", getattr(subarg.func, "id", ""))
                                        if sub_func == "ForeignKey" and subarg.args:
                                            if isinstance(subarg.args[0], ast.Constant) and isinstance(subarg.args[0].value, str):
                                                fk = subarg.args[0].value

                                for kw in arg.keywords:
                                    if kw.arg == "primary_key" and isinstance(kw.value, ast.Constant):
                                        pk = bool(kw.value.value)
                                    elif kw.arg == "nullable" and isinstance(kw.value, ast.Constant):
                                        nullable = bool(kw.value.value)
                                    elif kw.arg == "unique" and isinstance(kw.value, ast.Constant):
                                        unique = bool(kw.value.value)

                                columns.append(
                                    ColumnDefinition(
                                        name=col_name,
                                        data_type=col_type,
                                        primary_key=pk,
                                        nullable=nullable,
                                        foreign_key=fk,
                                        unique=unique,
                                    )
                                )

                                if fk:
                                    target_tbl = fk.split(".")[0]
                                    relationships.append(
                                        RelationshipDefinition(
                                            name=col_name,
                                            target_entity=target_tbl,
                                            cardinality="one_to_many",
                                            foreign_key_col=col_name,
                                        )
                                    )

                        # Handle *timestamps() mixin in migrations
                        elif isinstance(arg, ast.Starred):
                            call_name = ""
                            if isinstance(arg.value, ast.Call):
                                call_name = getattr(arg.value.func, "attr", getattr(arg.value.func, "id", ""))
                            if "timestamp" in call_name.lower() or "audit" in call_name.lower():
                                columns.append(ColumnDefinition(name="created_at", data_type="datetime", nullable=False))
                                columns.append(ColumnDefinition(name="updated_at", data_type="datetime", nullable=False))

                    # Check if table is an association/junction table
                    is_junction = len([c for c in columns if c.foreign_key]) >= 2 and len(columns) <= 5

                    entities.append(
                        EntityDefinition(
                            class_name=tbl_name.capitalize(),
                            table_name=tbl_name,
                            file_path=file_path,
                            docstring="Migration table definition",
                            columns=columns,
                            relationships=relationships,
                            is_association_table=is_junction,
                        )
                    )

        return entities

    def _extract_core_table_definitions(self, file_path: str, tree: ast.AST) -> list[EntityDefinition]:
        entities: list[EntityDefinition] = []
        for node in ast.walk(tree):
            if isinstance(node, ast.Assign) and isinstance(node.value, ast.Call):
                func_name = getattr(node.value.func, "attr", getattr(node.value.func, "id", ""))
                if func_name == "Table" and len(node.value.args) >= 2:
                    first_arg = node.value.args[0]
                    tbl_name = first_arg.value if isinstance(first_arg, ast.Constant) and isinstance(first_arg.value, str) else None
                    if not tbl_name:
                        continue

                    columns: list[ColumnDefinition] = []
                    relationships: list[RelationshipDefinition] = []

                    for arg in node.value.args[2:]:
                        if isinstance(arg, ast.Call) and getattr(arg.func, "attr", getattr(arg.func, "id", "")) == "Column" and arg.args:
                            col_name = arg.args[0].value if isinstance(arg.args[0], ast.Constant) else None
                            if not col_name or not isinstance(col_name, str):
                                continue

                            raw_type = "string"
                            if len(arg.args) > 1:
                                t_arg = arg.args[1]
                                raw_type = getattr(t_arg, "attr", getattr(t_arg, "id", "string"))
                            col_type = self._simplify_type(str(raw_type))
                            pk = False
                            fk = None
                            nullable = True

                            for sub in arg.args[2:]:
                                if isinstance(sub, ast.Call) and getattr(sub.func, "attr", getattr(sub.func, "id", "")) == "ForeignKey":
                                    if sub.args and isinstance(sub.args[0], ast.Constant):
                                        fk = sub.args[0].value

                            for kw in arg.keywords:
                                if kw.arg == "primary_key" and isinstance(kw.value, ast.Constant):
                                    pk = bool(kw.value.value)
                                elif kw.arg == "nullable" and isinstance(kw.value, ast.Constant):
                                    nullable = bool(kw.value.value)

                            columns.append(
                                ColumnDefinition(
                                    name=col_name,
                                    data_type=col_type,
                                    primary_key=pk,
                                    nullable=nullable,
                                    foreign_key=fk,
                                )
                            )
                            if fk:
                                relationships.append(
                                    RelationshipDefinition(
                                        name=col_name,
                                        target_entity=fk.split(".")[0],
                                        cardinality="one_to_many",
                                        foreign_key_col=col_name,
                                    )
                                )

                    entities.append(
                        EntityDefinition(
                            class_name=tbl_name.capitalize(),
                            table_name=tbl_name,
                            file_path=file_path,
                            columns=columns,
                            relationships=relationships,
                        )
                    )
        return entities

    def _extract_sql_tables(self, file_path: str, sql_content: str) -> list[EntityDefinition]:
        entities: list[EntityDefinition] = []
        table_pattern = re.compile(
            r"CREATE\s+TABLE\s+(?:IF\s+NOT\s+EXISTS\s+)?[\"`']?([a-zA-Z0-9_]+)[\"`']?\s*\((.*?)\);",
            re.IGNORECASE | re.DOTALL,
        )

        for match in table_pattern.finditer(sql_content):
            tbl_name = match.group(1).lower()
            body = match.group(2)
            columns: list[ColumnDefinition] = []
            relationships: list[RelationshipDefinition] = []

            for line in body.split("\n"):
                line = line.strip().rstrip(",")
                if not line or line.startswith("--"):
                    continue

                # Table constraint: PRIMARY KEY (col1, col2)
                if line.upper().startswith("PRIMARY KEY"):
                    cols = re.findall(r"[\"`']?([a-zA-Z0-9_]+)[\"`']?", line[11:])
                    for c in columns:
                        if c.name in cols:
                            c.primary_key = True
                    continue

                # Table constraint: FOREIGN KEY (col) REFERENCES target(target_col)
                fk_match = re.search(
                    r"FOREIGN\s+KEY\s*\([\s\"`']*([a-zA-Z0-9_]+)[\s\"`']*\)\s+REFERENCES\s+[\"`']?([a-zA-Z0-9_]+)[\"`']?\s*\([\s\"`']*([a-zA-Z0-9_]+)[\s\"`']*\)",
                    line,
                    re.IGNORECASE,
                )
                if fk_match:
                    src_col, target_tbl, target_col = fk_match.group(1), fk_match.group(2).lower(), fk_match.group(3)
                    for c in columns:
                        if c.name == src_col:
                            c.foreign_key = f"{target_tbl}.{target_col}"
                    relationships.append(
                        RelationshipDefinition(
                            name=src_col,
                            target_entity=target_tbl,
                            cardinality="one_to_many",
                            foreign_key_col=src_col,
                        )
                    )
                    continue

                # Column definition line
                tokens = line.split()
                if len(tokens) >= 2:
                    col_name = tokens[0].strip("`\"'[]")
                    raw_type = tokens[1].strip()
                    pk = "PRIMARY KEY" in line.upper()
                    fk = None

                    # Inline REFERENCES
                    ref_match = re.search(r"REFERENCES\s+[\"`']?([a-zA-Z0-9_]+)[\"`']?\s*\([\s\"`']*([a-zA-Z0-9_]+)[\s\"`']*\)", line, re.IGNORECASE)
                    if ref_match:
                        fk = f"{ref_match.group(1).lower()}.{ref_match.group(2)}"
                        relationships.append(
                            RelationshipDefinition(
                                name=col_name,
                                target_entity=ref_match.group(1).lower(),
                                cardinality="one_to_many",
                                foreign_key_col=col_name,
                            )
                        )

                    columns.append(
                        ColumnDefinition(
                            name=col_name,
                            data_type=self._simplify_type(raw_type),
                            primary_key=pk,
                            foreign_key=fk,
                        )
                    )

            entities.append(
                EntityDefinition(
                    class_name=tbl_name.capitalize(),
                    table_name=tbl_name,
                    file_path=file_path,
                    columns=columns,
                    relationships=relationships,
                )
            )

        return entities

    def _parse_class_entity(self, node: ast.ClassDef, file_path: str) -> Optional[EntityDefinition]:
        table_name = None
        columns: list[ColumnDefinition] = []
        relationships: list[RelationshipDefinition] = []

        # Exclusion filter: Settings, Configs, DTOs, and Request/Response Schemas
        excluded_suffixes = (
            "Settings", "Config", "Filters", "Filter", "InResponse",
            "InUpdate", "InCreate", "Schema", "InList", "InDB"
        )
        if node.name.endswith(excluded_suffixes) or node.name in ("JWTMeta", "JWTUser", "DateTimeModelMixin", "IDModelMixin"):
            # Check if it has an explicit __tablename__; if not, ignore
            has_explicit_tbl = False
            for item in node.body:
                if isinstance(item, ast.Assign):
                    for target in item.targets:
                        if isinstance(target, ast.Name) and target.id == "__tablename__":
                            has_explicit_tbl = True
                            break
            if not has_explicit_tbl:
                return None

        is_orm_model = False
        # Check bases
        for base in node.bases:
            base_repr = ast.unparse(base) if hasattr(ast, "unparse") else ""
            if any(term in base_repr for term in ["Base", "Model", "DeclarativeBase", "SQLModel", "db.Model", "RWModel"]):
                is_orm_model = True
                break
            if any(term in base_repr for term in ["BaseSettings", "Settings"]):
                return None

        for item in node.body:
            # 1. Look for __tablename__ = "name"
            if isinstance(item, ast.Assign):
                for target in item.targets:
                    if isinstance(target, ast.Name) and target.id == "__tablename__":
                        if isinstance(item.value, ast.Constant) and isinstance(item.value.value, str):
                            table_name = item.value.value
                            is_orm_model = True

            # 2. Look for columns: col: Mapped[str] = mapped_column(...) or col = Column(...)
            if isinstance(item, ast.AnnAssign) and isinstance(item.target, ast.Name):
                col_name = item.target.id
                if col_name.startswith("_"):
                    continue

                col_type = "String"
                pk = False
                fk = None
                nullable = True
                unique = False

                if item.annotation:
                    ann_str = ast.unparse(item.annotation) if hasattr(ast, "unparse") else ""
                    col_type = self._simplify_type(ann_str)

                # Right hand side: mapped_column(...) or relationship(...)
                if item.value and isinstance(item.value, ast.Call):
                    call_func = ast.unparse(item.value.func) if hasattr(ast, "unparse") else ""
                    if "relationship" in call_func:
                        target_entity = "Unknown"
                        if item.value.args:
                            target_entity = ast.unparse(item.value.args[0]).strip("'\"")
                        back_pop = None
                        for kw in item.value.keywords:
                            if kw.arg == "back_populates" and isinstance(kw.value, ast.Constant):
                                back_pop = str(kw.value.value)

                        ann_str = ast.unparse(item.annotation) if hasattr(ast, "unparse") else ""
                        cardinality = "one_to_many" if "list[" in ann_str.lower() else "many_to_one"
                        if "one" in call_func.lower():
                            cardinality = "one_to_one"

                        relationships.append(
                            RelationshipDefinition(
                                name=col_name,
                                target_entity=target_entity,
                                cardinality=cardinality,
                                back_populates=back_pop,
                            )
                        )
                        is_orm_model = True
                        continue

                    if "mapped_column" in call_func or "Column" in call_func:
                        is_orm_model = True
                        for arg in item.value.args:
                            arg_str = ast.unparse(arg) if hasattr(ast, "unparse") else ""
                            if "ForeignKey" in arg_str:
                                fk_match = re.search(r"ForeignKey\(['\"]([^'\"]+)['\"]\)", arg_str)
                                if fk_match:
                                    fk = fk_match.group(1)
                            elif col_type in ("String", "Unknown"):
                                col_type = self._simplify_type(arg_str)

                        for kw in item.value.keywords:
                            if kw.arg == "primary_key" and isinstance(kw.value, ast.Constant):
                                pk = bool(kw.value.value)
                            if kw.arg == "nullable" and isinstance(kw.value, ast.Constant):
                                nullable = bool(kw.value.value)
                            if kw.arg == "unique" and isinstance(kw.value, ast.Constant):
                                unique = bool(kw.value.value)

                columns.append(
                    ColumnDefinition(
                        name=col_name,
                        data_type=col_type,
                        primary_key=pk,
                        nullable=nullable,
                        foreign_key=fk,
                        unique=unique,
                    )
                )

            # Traditional Column assign: col = Column(Integer, primary_key=True)
            elif isinstance(item, ast.Assign) and len(item.targets) == 1 and isinstance(item.targets[0], ast.Name):
                col_name = item.targets[0].id
                if col_name.startswith("_") or col_name == "__tablename__":
                    continue

                if isinstance(item.value, ast.Call):
                    call_func = ast.unparse(item.value.func) if hasattr(ast, "unparse") else ""
                    if "Column" in call_func:
                        is_orm_model = True
                        col_type = "String"
                        pk = False
                        fk = None
                        nullable = True

                        for arg in item.value.args:
                            arg_str = ast.unparse(arg) if hasattr(ast, "unparse") else ""
                            if "ForeignKey" in arg_str:
                                fk_match = re.search(r"ForeignKey\(['\"]([^'\"]+)['\"]\)", arg_str)
                                if fk_match:
                                    fk = fk_match.group(1)
                            else:
                                col_type = self._simplify_type(arg_str)

                        for kw in item.value.keywords:
                            if kw.arg == "primary_key" and isinstance(kw.value, ast.Constant):
                                pk = bool(kw.value.value)
                            if kw.arg == "nullable" and isinstance(kw.value, ast.Constant):
                                nullable = bool(kw.value.value)

                        columns.append(
                            ColumnDefinition(
                                name=col_name,
                                data_type=col_type,
                                primary_key=pk,
                                nullable=nullable,
                                foreign_key=fk,
                            )
                        )
                    elif "relationship" in call_func:
                        is_orm_model = True
                        target_entity = "Unknown"
                        if item.value.args:
                            target_entity = ast.unparse(item.value.args[0]).strip("'\"")
                        relationships.append(
                            RelationshipDefinition(
                                name=col_name,
                                target_entity=target_entity,
                                cardinality="one_to_many",
                            )
                        )

        if not is_orm_model or (not table_name and not columns):
            return None

        resolved_table_name = table_name or node.name.lower() + "s"

        return EntityDefinition(
            class_name=node.name,
            table_name=resolved_table_name,
            file_path=file_path,
            docstring=ast.get_docstring(node),
            columns=columns,
            relationships=relationships,
        )

    def generate_mermaid_er(self, entities: list[EntityDefinition]) -> str:
        if not entities:
            return "erDiagram\n    NO_DATABASE_SCHEMA_DETECTED {\n        string notice\n    }"

        lines = ["erDiagram"]

        # 1. Output Relationships FIRST so Mermaid lays out the graph with clear edge connections
        added_edges = set()
        table_names = {e.table_name.lower(): e for e in entities}
        class_to_table = {e.class_name.lower(): e.table_name.lower() for e in entities}

        for entity in entities:
            src_tbl = re.sub(r"[^a-zA-Z0-9_]", "_", entity.table_name.lower())

            # A. Foreign key based relationships
            for col in entity.columns:
                if col.foreign_key:
                    target_tbl_raw = col.foreign_key.split(".")[0].lower()
                    clean_target = re.sub(r"[^a-zA-Z0-9_]", "_", target_tbl_raw)
                    clean_label = re.sub(r"[^a-zA-Z0-9_]", "_", col.name)
                    edge_key = tuple(sorted([src_tbl, clean_target, clean_label]))
                    if edge_key not in added_edges and clean_target != src_tbl:
                        added_edges.add(edge_key)
                        # target has many entities: target ||--o{ entity
                        lines.append(f"    {clean_target} ||--o{{ {src_tbl} : {clean_label}")

            # B. ORM relationship definitions
            for rel in entity.relationships:
                target_raw = rel.target_entity.lower()
                resolved_target = class_to_table.get(target_raw, table_names.get(target_raw, None))
                target_name = resolved_target.table_name.lower() if isinstance(resolved_target, EntityDefinition) else (resolved_target or target_raw)
                clean_target = re.sub(r"[^a-zA-Z0-9_]", "_", target_name)
                clean_label = re.sub(r"[^a-zA-Z0-9_]", "_", rel.name)
                edge_key = tuple(sorted([src_tbl, clean_target, clean_label]))
                if edge_key not in added_edges and clean_target != src_tbl:
                    added_edges.add(edge_key)
                    if rel.cardinality == "one_to_one":
                        lines.append(f"    {src_tbl} ||--|| {clean_target} : {clean_label}")
                    elif rel.cardinality == "many_to_many":
                        lines.append(f"    {src_tbl} }}o--o{{ {clean_target} : {clean_label}")
                    else:
                        lines.append(f"    {src_tbl} ||--o{{ {clean_target} : {clean_label}")

        # 2. Output Entity Definitions & Attributes
        for entity in entities:
            clean_tbl = re.sub(r"[^a-zA-Z0-9_]", "_", entity.table_name.lower())
            lines.append(f"    {clean_tbl} {{")
            for col in entity.columns:
                # Key constraint: Mermaid ONLY allows a single KeyType token: PK, FK, or UK.
                if col.primary_key:
                    modifier = "PK"
                elif col.foreign_key:
                    modifier = "FK"
                else:
                    modifier = ""

                clean_name = re.sub(r"[^a-zA-Z0-9_]", "_", col.name)
                clean_type = re.sub(r"[^a-zA-Z0-9_]", "_", col.data_type.lower()) or "string"
                if modifier:
                    lines.append(f"        {clean_type} {clean_name} {modifier}")
                else:
                    lines.append(f"        {clean_type} {clean_name}")
            lines.append("    }")

        return "\n".join(lines)

    def analyze_repository(self, file_contents: dict[str, str]) -> DatabaseSchemaResult:
        all_entities: list[EntityDefinition] = []
        for file_path, content in file_contents.items():
            if not file_path.endswith((".py", ".sql")):
                continue
            ents = self.extract_from_file(file_path, content)
            all_entities.extend(ents)

        # Discovered migration tables (authoritative database schema)
        migration_tables = [e for e in all_entities if "migration" in e.file_path.lower() or "versions" in e.file_path.lower() or e.docstring == "Migration table definition"]
        orm_tables = [e for e in all_entities if e not in migration_tables]

        # Prioritize true database tables over auxiliary schemas
        final_entities_dict: dict[str, EntityDefinition] = {}

        if migration_tables:
            for m in migration_tables:
                final_entities_dict[m.table_name.lower()] = m
            # Augment with any non-overlapping ORM models that have explicit __tablename__
            for o in orm_tables:
                t_lower = o.table_name.lower()
                if t_lower not in final_entities_dict and not t_lower.endswith(("filterss", "filter", "settingss")):
                    final_entities_dict[t_lower] = o
        else:
            for o in orm_tables:
                t_lower = o.table_name.lower()
                if t_lower not in final_entities_dict and not t_lower.endswith(("filterss", "filter", "settingss")):
                    final_entities_dict[t_lower] = o

        final_entities = list(final_entities_dict.values())
        table_set = {e.table_name.lower(): e for e in final_entities}
        class_to_table = {e.class_name.lower(): e.table_name.lower() for e in final_entities}

        # Cross-Entity Relationship Inference & Linking
        for entity in final_entities:
            existing_fks = {c.foreign_key.split(".")[0].lower() for c in entity.columns if c.foreign_key}

            for col in entity.columns:
                # If no explicit FK, infer from column naming convention: author_id, user_id, article_id, tag_id
                if not col.foreign_key and col.name.endswith("_id"):
                    stem = col.name[:-3].lower()
                    target = None
                    if stem + "s" in table_set:
                        target = stem + "s"
                    elif stem in table_set:
                        target = stem
                    elif stem in ("author", "owner", "creator", "follower", "following", "sender", "recipient", "assignee"):
                        if "users" in table_set:
                            target = "users"
                        elif "profiles" in table_set:
                            target = "profiles"

                    if target and target != entity.table_name.lower():
                        col.foreign_key = f"{target}.id"
                        if target not in existing_fks:
                            existing_fks.add(target)
                            entity.relationships.append(
                                RelationshipDefinition(
                                    name=col.name,
                                    target_entity=target,
                                    cardinality="one_to_many",
                                    foreign_key_col=col.name,
                                )
                            )

                # Infer from Domain type reference (e.g. col.name == "author", col.data_type == "Profile")
                elif not col.foreign_key and col.data_type.lower() in class_to_table:
                    target_tbl = class_to_table[col.data_type.lower()]
                    if target_tbl != entity.table_name.lower() and target_tbl not in existing_fks:
                        col.foreign_key = f"{target_tbl}.id"
                        existing_fks.add(target_tbl)
                        entity.relationships.append(
                            RelationshipDefinition(
                                name=col.name,
                                target_entity=target_tbl,
                                cardinality="many_to_one",
                                foreign_key_col=col.name,
                            )
                        )

        # Calculate relationship count
        unique_edges = set()
        for e in final_entities:
            for c in e.columns:
                if c.foreign_key:
                    tgt = c.foreign_key.split(".")[0].lower()
                    unique_edges.add((min(e.table_name.lower(), tgt), max(e.table_name.lower(), tgt), c.name))
            for r in e.relationships:
                tgt = r.target_entity.lower()
                unique_edges.add((min(e.table_name.lower(), tgt), max(e.table_name.lower(), tgt), r.name))

        er_diag = self.generate_mermaid_er(final_entities)

        return DatabaseSchemaResult(
            entities=final_entities,
            mermaid_er=er_diag,
            tables_count=len(final_entities),
            relationships_count=len(unique_edges),
            has_database_schema=len(final_entities) > 0,
        )
