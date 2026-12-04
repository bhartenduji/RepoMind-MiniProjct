import re
from typing import Optional, Any
from pydantic import BaseModel

from .python_ast import ExtractedSymbol, PythonAstExtractor

# Try importing tree_sitter and language modules
HAVE_TREE_SITTER = False
try:
    from tree_sitter import Language, Parser
    HAVE_TREE_SITTER = True
except ImportError:
    Language = None
    Parser = None

LANGUAGE_MODULES = {
    "python": ("tree_sitter_python", "language"),
    "javascript": ("tree_sitter_javascript", "language"),
    "typescript": ("tree_sitter_typescript", "language_typescript"),
    "tsx": ("tree_sitter_typescript", "language_tsx"),
    "java": ("tree_sitter_java", "language"),
}


class ParserRegistry:
    """Manages Tree-sitter parsers for supported programming languages."""

    def __init__(self):
        self._parsers: dict[str, Any] = {}
        self._languages: dict[str, Any] = {}
        self._init_parsers()

    def _init_parsers(self):
        if not HAVE_TREE_SITTER or Parser is None or Language is None:
            return

        for lang_name, (mod_name, function_name) in LANGUAGE_MODULES.items():
            try:
                mod = __import__(mod_name)
                lang_fn = getattr(mod, function_name, None)
                if callable(lang_fn):
                    lang_obj = Language(lang_fn())
                    parser = Parser(lang_obj)
                    self._languages[lang_name] = lang_obj
                    self._parsers[lang_name] = parser
            except Exception:
                pass

    def is_language_supported(self, language: str) -> bool:
        return language in self._parsers

    def parse(self, source_code: bytes | str, language: str) -> tuple[Optional[Any], Optional[str]]:
        """Parses source code into a tree-sitter Tree. Returns (tree, error_message)."""
        if isinstance(source_code, str):
            source_code = source_code.encode("utf-8", errors="ignore")

        parser = self._parsers.get(language.lower())
        if parser is None:
            return None, f"Tree-sitter parser not available for language: {language}"

        try:
            tree = parser.parse(source_code)
            if tree is None:
                return None, f"Tree-sitter parse produced None for {language}"
            return tree, None
        except Exception as e:
            return None, f"Tree-sitter parsing error: {str(e)}"


class SymbolExtractor:
    """Extracts symbols (classes, functions, methods, interfaces, imports) across languages."""

    def __init__(self, repo_id: str = "repo", file_path: str = "", parser_registry: Optional[ParserRegistry] = None):
        self.repo_id = repo_id
        self.file_path = file_path
        self.registry = parser_registry or ParserRegistry()
        self.python_ast_extractor = PythonAstExtractor(repo_id=repo_id, file_path=file_path)

    def _make_stable_id(self, language: str, symbol_type: str, qualified_name: str) -> str:
        return f"{self.repo_id}:{self.file_path}:{language}:{symbol_type}:{qualified_name}"

    def extract(self, source_code: str | bytes, language: str) -> list[ExtractedSymbol]:
        lang = language.lower()
        if lang == "python":
            # Python AST provides the richest metadata for Python code
            symbols = self.python_ast_extractor.extract_symbols(source_code)
            if symbols:
                return symbols

        if isinstance(source_code, bytes):
            code_str = source_code.decode("utf-8", errors="ignore")
            code_bytes = source_code
        else:
            code_str = source_code
            code_bytes = source_code.encode("utf-8", errors="ignore")

        # TSX uses the TSX grammar while preserving the indexed language label.
        parser_lang = "tsx" if lang == "typescript" and self.file_path.lower().endswith(".tsx") else lang
        if self.registry.is_language_supported(parser_lang):
            tree, _ = self.registry.parse(code_bytes, parser_lang)
            if tree is not None:
                ts_symbols = self._extract_from_tree(tree, code_bytes, lang)
                if ts_symbols:
                    if lang in ("javascript", "typescript"):
                        heuristic = self._extract_js_ts_heuristic(code_str, lang)
                        seen = {(item.name, item.symbol_type, item.start_line) for item in ts_symbols}
                        ts_symbols.extend(item for item in heuristic
                                          if (item.name, item.symbol_type, item.start_line) not in seen)
                    return ts_symbols

        # Heuristic fallback for JavaScript / TypeScript / Java
        if lang in ("javascript", "typescript"):
            return self._extract_js_ts_heuristic(code_str, lang)
        elif lang == "java":
            return self._extract_java_heuristic(code_str)

        return []

    def _extract_from_tree(self, tree: Any, code_bytes: bytes, language: str) -> list[ExtractedSymbol]:
        symbols: list[ExtractedSymbol] = []
        root = tree.root_node

        def node_text(node) -> str:
            return code_bytes[node.start_byte:node.end_byte].decode("utf-8", errors="ignore")

        def visit(node, current_scope: list[str]):
            ntype = node.type

            # Functions
            if ntype in ("function_declaration", "function_definition", "method_declaration", "method_definition"):
                name_node = node.child_by_field_name("name")
                name = node_text(name_node) if name_node else "anonymous"
                parent_scope = ".".join(current_scope)
                qname = f"{parent_scope}.{name}" if parent_scope else name
                stype = "method" if current_scope else "function"

                symbols.append(
                    ExtractedSymbol(
                        name=name,
                        qualified_name=qname,
                        symbol_type=stype,
                        language=language,
                        start_line=node.start_point[0] + 1,
                        end_line=node.end_point[0] + 1,
                        signature=node_text(node).split("{")[0].strip(),
                        parent_symbol_name=current_scope[-1] if current_scope else None,
                        stable_id=self._make_stable_id(language, stype, qname),
                    )
                )

            # Classes
            elif ntype in ("class_declaration", "class_definition"):
                name_node = node.child_by_field_name("name")
                name = node_text(name_node) if name_node else "AnonymousClass"
                parent_scope = ".".join(current_scope)
                qname = f"{parent_scope}.{name}" if parent_scope else name

                symbols.append(
                    ExtractedSymbol(
                        name=name,
                        qualified_name=qname,
                        symbol_type="class",
                        language=language,
                        start_line=node.start_point[0] + 1,
                        end_line=node.end_point[0] + 1,
                        signature=node_text(node).split("{")[0].strip(),
                        parent_symbol_name=current_scope[-1] if current_scope else None,
                        stable_id=self._make_stable_id(language, "class", qname),
                    )
                )
                new_scope = current_scope + [name]
                for child in node.children:
                    visit(child, new_scope)
                return

            # Interfaces (TypeScript / Java)
            elif ntype == "interface_declaration":
                name_node = node.child_by_field_name("name")
                name = node_text(name_node) if name_node else "AnonymousInterface"
                parent_scope = ".".join(current_scope)
                qname = f"{parent_scope}.{name}" if parent_scope else name

                symbols.append(
                    ExtractedSymbol(
                        name=name,
                        qualified_name=qname,
                        symbol_type="interface",
                        language=language,
                        start_line=node.start_point[0] + 1,
                        end_line=node.end_point[0] + 1,
                        signature=node_text(node).split("{")[0].strip(),
                        parent_symbol_name=current_scope[-1] if current_scope else None,
                        stable_id=self._make_stable_id(language, "interface", qname),
                    )
                )
                new_scope = current_scope + [name]
                for child in node.children:
                    visit(child, new_scope)
                return

            for child in node.children:
                visit(child, current_scope)

        visit(root, [])
        return symbols

    def _extract_js_ts_heuristic(self, code: str, language: str) -> list[ExtractedSymbol]:
        symbols: list[ExtractedSymbol] = []
        lines = code.splitlines()

        # Class patterns
        class_pattern = re.compile(r"^\s*(?:export\s+)?(?:default\s+)?class\s+([A-Za-z0-9_$]+)(?:\s+extends\s+[A-Za-z0-9_$]+)?")
        # Interface patterns
        interface_pattern = re.compile(r"^\s*(?:export\s+)?interface\s+([A-Za-z0-9_$]+)")
        # Function patterns: function foo( or export function foo(
        func_pattern = re.compile(r"^\s*(?:export\s+)?(?:async\s+)?function\s+([A-Za-z0-9_$]+)\s*\((.*?)\)")
        # Const arrow function: const foo = (...) =>
        arrow_pattern = re.compile(r"^\s*(?:export\s+)?(?:const|let|var)\s+([A-Za-z0-9_$]+)\s*=\s*(?:async\s*)?(?:\((.*?)\)|([A-Za-z_$][A-Za-z0-9_$]*))\s*=>")
        # Import pattern
        import_pattern = re.compile(r"^\s*import\s+.*?from\s+['\"](.*?)['\"]|^\s*const\s+.*?=\s*require\(['\"](.*?)['\"]\)")

        current_class: Optional[str] = None
        brace_depth = 0
        class_brace_depth = 0

        for line_num, line in enumerate(lines, start=1):
            sline = line.strip()

            # Imports
            imp_match = import_pattern.match(line)
            if imp_match:
                module = imp_match.group(1) or imp_match.group(2) or sline
                symbols.append(
                    ExtractedSymbol(
                        name=module,
                        qualified_name=module,
                        symbol_type="import",
                        language=language,
                        start_line=line_num,
                        end_line=line_num,
                        signature=sline,
                        stable_id=self._make_stable_id(language, "import", module),
                    )
                )
                continue

            # Classes
            cls_match = class_pattern.match(line)
            if cls_match:
                name = cls_match.group(1)
                current_class = name
                class_brace_depth = brace_depth + line.count("{") - line.count("}")
                symbols.append(
                    ExtractedSymbol(
                        name=name,
                        qualified_name=name,
                        symbol_type="class",
                        language=language,
                        start_line=line_num,
                        end_line=line_num,
                        signature=sline.rstrip("{").strip(),
                        stable_id=self._make_stable_id(language, "class", name),
                    )
                )

            # Interfaces
            if_match = interface_pattern.match(line)
            if if_match:
                name = if_match.group(1)
                symbols.append(
                    ExtractedSymbol(
                        name=name,
                        qualified_name=name,
                        symbol_type="interface",
                        language=language,
                        start_line=line_num,
                        end_line=line_num,
                        signature=sline.rstrip("{").strip(),
                        stable_id=self._make_stable_id(language, "interface", name),
                    )
                )

            # Functions
            fn_match = func_pattern.match(line)
            if fn_match:
                name = fn_match.group(1)
                symbols.append(
                    ExtractedSymbol(
                        name=name,
                        qualified_name=name,
                        symbol_type="function",
                        language=language,
                        start_line=line_num,
                        end_line=line_num,
                        signature=sline.rstrip("{").strip(),
                        stable_id=self._make_stable_id(language, "function", name),
                    )
                )

            # Arrow Functions
            ar_match = arrow_pattern.match(line)
            if ar_match:
                name = ar_match.group(1)
                symbols.append(
                    ExtractedSymbol(
                        name=name,
                        qualified_name=name,
                        symbol_type="function",
                        language=language,
                        start_line=line_num,
                        end_line=line_num,
                        signature=sline.rstrip("{").strip(),
                        stable_id=self._make_stable_id(language, "function", name),
                    )
                )

            brace_depth += line.count("{") - line.count("}")
            if current_class and brace_depth < class_brace_depth:
                current_class = None

        return symbols

    def _extract_java_heuristic(self, code: str) -> list[ExtractedSymbol]:
        symbols: list[ExtractedSymbol] = []
        lines = code.splitlines()

        class_pattern = re.compile(r"^\s*(?:public|protected|private|static|\s)*class\s+([A-Za-z0-9_$]+)")
        interface_pattern = re.compile(r"^\s*(?:public|protected|private|\s)*interface\s+([A-Za-z0-9_$]+)")
        method_pattern = re.compile(r"^\s*(?:public|protected|private|static|final|\s)+[\w<>\[\]]+\s+([A-Za-z0-9_$]+)\s*\((.*?)\)\s*(?:throws\s+[\w,\s]+)?\s*\{?")
        import_pattern = re.compile(r"^\s*import\s+(?:static\s+)?([A-Za-z0-9_$.*]+);")

        current_class: Optional[str] = None
        brace_depth = 0
        class_brace_depth = 0

        for line_num, line in enumerate(lines, start=1):
            sline = line.strip()

            imp_match = import_pattern.match(line)
            if imp_match:
                pkg = imp_match.group(1)
                symbols.append(
                    ExtractedSymbol(
                        name=pkg.split(".")[-1],
                        qualified_name=pkg,
                        symbol_type="import",
                        language="java",
                        start_line=line_num,
                        end_line=line_num,
                        signature=sline,
                        stable_id=self._make_stable_id("java", "import", pkg),
                    )
                )
                continue

            cls_match = class_pattern.match(line)
            if cls_match:
                name = cls_match.group(1)
                current_class = name
                class_brace_depth = brace_depth + line.count("{") - line.count("}")
                symbols.append(
                    ExtractedSymbol(
                        name=name,
                        qualified_name=name,
                        symbol_type="class",
                        language="java",
                        start_line=line_num,
                        end_line=line_num,
                        signature=sline.rstrip("{").strip(),
                        stable_id=self._make_stable_id("java", "class", name),
                    )
                )

            if_match = interface_pattern.match(line)
            if if_match:
                name = if_match.group(1)
                symbols.append(
                    ExtractedSymbol(
                        name=name,
                        qualified_name=name,
                        symbol_type="interface",
                        language="java",
                        start_line=line_num,
                        end_line=line_num,
                        signature=sline.rstrip("{").strip(),
                        stable_id=self._make_stable_id("java", "interface", name),
                    )
                )

            meth_match = method_pattern.match(line)
            if meth_match and not cls_match and not if_match:
                name = meth_match.group(1)
                if name not in ("if", "for", "while", "switch", "catch"):
                    qname = f"{current_class}.{name}" if current_class else name
                    stype = "method" if current_class else "function"
                    symbols.append(
                        ExtractedSymbol(
                            name=name,
                            qualified_name=qname,
                            symbol_type=stype,
                            language="java",
                            start_line=line_num,
                            end_line=line_num,
                            signature=sline.rstrip("{").strip(),
                            parent_symbol_name=current_class,
                            stable_id=self._make_stable_id("java", stype, qname),
                        )
                    )

            brace_depth += line.count("{") - line.count("}")
            if current_class and brace_depth < class_brace_depth:
                current_class = None

        return symbols
