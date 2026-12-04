import ast
from typing import Optional
from pydantic import BaseModel


class ExtractedSymbol(BaseModel):
    name: str
    qualified_name: str
    symbol_type: str  # function, method, class, interface, import, variable, call
    language: str
    start_line: int
    end_line: int
    signature: Optional[str] = None
    docstring: Optional[str] = None
    parent_symbol_name: Optional[str] = None
    stable_id: Optional[str] = None


class PythonAstExtractor:
    """Extracts symbols from Python source code using the standard library ast module."""

    def __init__(self, repo_id: str = "repo", file_path: str = ""):
        self.repo_id = repo_id
        self.file_path = file_path

    def _make_stable_id(self, symbol_type: str, qualified_name: str) -> str:
        return f"{self.repo_id}:{self.file_path}:python:{symbol_type}:{qualified_name}"

    def extract_symbols(self, source_code: str | bytes) -> list[ExtractedSymbol]:
        if isinstance(source_code, bytes):
            source_code = source_code.decode("utf-8", errors="ignore")

        try:
            tree = ast.parse(source_code)
        except Exception:
            return []

        symbols: list[ExtractedSymbol] = []

        class ASTVisitor(ast.NodeVisitor):
            def __init__(self, outer: "PythonAstExtractor"):
                self.outer = outer
                self.scope_stack: list[str] = []

            def _current_prefix(self) -> str:
                return ".".join(self.scope_stack)

            def _format_arg(self, arg: ast.arg) -> str:
                name = arg.arg
                if arg.annotation:
                    try:
                        ann = ast.unparse(arg.annotation)
                        return f"{name}: {ann}"
                    except Exception:
                        return name
                return name

            def _format_signature(self, node: ast.FunctionDef | ast.AsyncFunctionDef) -> str:
                args = []
                # Positional only args (Python 3.8+)
                posonly = getattr(node.args, "posonlyargs", [])
                for arg in posonly:
                    args.append(self._format_arg(arg))
                if posonly:
                    args.append("/")

                for arg in node.args.args:
                    args.append(self._format_arg(arg))

                if node.args.vararg:
                    args.append(f"*{self._format_arg(node.args.vararg)}")

                for arg in node.args.kwonlyargs:
                    args.append(self._format_arg(arg))

                if node.args.kwarg:
                    args.append(f"**{self._format_arg(node.args.kwarg)}")

                sig = f"({', '.join(args)})"
                if node.returns:
                    try:
                        ret = ast.unparse(node.returns)
                        sig += f" -> {ret}"
                    except Exception:
                        pass
                return sig

            def visit_ClassDef(self, node: ast.ClassDef):
                prefix = self._current_prefix()
                qname = f"{prefix}.{node.name}" if prefix else node.name
                parent = self.scope_stack[-1] if self.scope_stack else None

                bases_str = ""
                if node.bases:
                    try:
                        bases_str = f"({', '.join(ast.unparse(b) for b in node.bases)})"
                    except Exception:
                        bases_str = "(...)"

                docstring = ast.get_docstring(node)
                start_line = node.lineno
                end_line = getattr(node, "end_lineno", node.lineno) or node.lineno

                symbols.append(
                    ExtractedSymbol(
                        name=node.name,
                        qualified_name=qname,
                        symbol_type="class",
                        language="python",
                        start_line=start_line,
                        end_line=end_line,
                        signature=f"class {node.name}{bases_str}",
                        docstring=docstring,
                        parent_symbol_name=parent,
                        stable_id=self.outer._make_stable_id("class", qname),
                    )
                )

                self.scope_stack.append(node.name)
                self.generic_visit(node)
                self.scope_stack.pop()

            def _visit_function(self, node: ast.FunctionDef | ast.AsyncFunctionDef, is_async: bool = False):
                prefix = self._current_prefix()
                qname = f"{prefix}.{node.name}" if prefix else node.name
                parent = self.scope_stack[-1] if self.scope_stack else None
                is_method = bool(parent)

                symbol_type = "method" if is_method else "function"
                sig = self._format_signature(node)
                async_prefix = "async " if is_async else ""
                signature = f"{async_prefix}def {node.name}{sig}"

                docstring = ast.get_docstring(node)
                start_line = node.lineno
                end_line = getattr(node, "end_lineno", node.lineno) or node.lineno

                symbols.append(
                    ExtractedSymbol(
                        name=node.name,
                        qualified_name=qname,
                        symbol_type=symbol_type,
                        language="python",
                        start_line=start_line,
                        end_line=end_line,
                        signature=signature,
                        docstring=docstring,
                        parent_symbol_name=parent,
                        stable_id=self.outer._make_stable_id(symbol_type, qname),
                    )
                )

                self.scope_stack.append(node.name)
                self.generic_visit(node)
                self.scope_stack.pop()

            def visit_FunctionDef(self, node: ast.FunctionDef):
                self._visit_function(node, is_async=False)

            def visit_AsyncFunctionDef(self, node: ast.AsyncFunctionDef):
                self._visit_function(node, is_async=True)

            def visit_Import(self, node: ast.Import):
                for alias in node.names:
                    name = alias.name
                    asname = f" as {alias.asname}" if alias.asname else ""
                    symbols.append(
                        ExtractedSymbol(
                            name=name,
                            qualified_name=name,
                            symbol_type="import",
                            language="python",
                            start_line=node.lineno,
                            end_line=getattr(node, "end_lineno", node.lineno) or node.lineno,
                            signature=f"import {name}{asname}",
                            docstring=None,
                            parent_symbol_name=None,
                            stable_id=self.outer._make_stable_id("import", name),
                        )
                    )

            def visit_ImportFrom(self, node: ast.ImportFrom):
                module = node.module or ""
                for alias in node.names:
                    name = alias.name
                    asname = f" as {alias.asname}" if alias.asname else ""
                    qname = f"{module}.{name}" if module else name
                    symbols.append(
                        ExtractedSymbol(
                            name=name,
                            qualified_name=qname,
                            symbol_type="import",
                            language="python",
                            start_line=node.lineno,
                            end_line=getattr(node, "end_lineno", node.lineno) or node.lineno,
                            signature=f"from {module} import {name}{asname}",
                            docstring=None,
                            parent_symbol_name=None,
                            stable_id=self.outer._make_stable_id("import", qname),
                        )
                    )

        visitor = ASTVisitor(self)
        visitor.visit(tree)
        return symbols
