"""AST checks for package imports shadowing explicitly imported submodules."""
import ast


def _is_from_import_condition(test: ast.expr) -> bool:
    if not isinstance(test, ast.Compare) or not any(isinstance(op, ast.Eq) for op in test.ops):
        return False
    if any(isinstance(value, ast.Constant) and value.value == "from" for value in test.comparators):
        if isinstance(test.left, ast.Name) and test.left.id in {"import_type", "import_kind"}:
            return True
    call = test.left
    return (
        isinstance(call, ast.Call)
        and isinstance(call.func, ast.Attribute)
        and call.func.attr == "get"
        and isinstance(call.func.value, ast.Name)
        and call.func.value.id in {"import_record", "record", "import_info"}
        and bool(call.args)
        and isinstance(call.args[0], ast.Constant)
        and call.args[0].value == "type"
        and any(isinstance(value, ast.Constant) and value.value == "from" for value in test.comparators)
    )


def scan_import_resolution(source: str, tree: ast.AST | None = None) -> list[dict[str, object]]:
    """Find an early package return that precedes a `from package import module` check."""
    try:
        parsed = tree if tree is not None else ast.parse(source)
    except SyntaxError:
        return []

    findings: list[dict[str, object]] = []
    for function in (node for node in ast.walk(parsed) if isinstance(node, (ast.FunctionDef, ast.AsyncFunctionDef))):
        from_branches = [node for node in ast.walk(function) if isinstance(node, ast.If) and _is_from_import_condition(node.test)]
        for from_branch in from_branches:
            branch_nodes = [child for statement in from_branch.body for child in ast.walk(statement)]
            assignments = [
                node for node in branch_nodes
                if isinstance(node, (ast.Assign, ast.AnnAssign))
                and isinstance(node.value, ast.JoinedStr)
                and any(isinstance(part, ast.FormattedValue) and isinstance(part.value, ast.Name) and part.value.id in {"module_name", "module"} for part in node.value.values)
                and any(isinstance(part, ast.FormattedValue) and isinstance(part.value, ast.Name) and part.value.id in {"imported_name", "name"} for part in node.value.values)
            ]
            if not assignments:
                continue
            combined_line = min(item.lineno for item in assignments)
            exact_package_returns: list[ast.If] = []
            for node in branch_nodes:
                if not isinstance(node, ast.If) or not isinstance(node.test, ast.Compare):
                    continue
                test = node.test
                if not any(isinstance(op, ast.In) for op in test.ops):
                    continue
                if not (isinstance(test.left, ast.Name) and test.left.id in {"module_name", "module"}):
                    continue
                if not any(isinstance(comparator, ast.Name) and comparator.id in {"module_map", "modules"} for comparator in test.comparators):
                    continue
                has_same_lookup_return = any(
                    isinstance(child, ast.Return)
                    and isinstance(child.value, ast.Subscript)
                    and isinstance(child.value.value, ast.Name)
                    and child.value.value.id in {"module_map", "modules"}
                    and isinstance(child.value.slice, ast.Name)
                    and child.value.slice.id in {"module_name", "module"}
                    for statement in node.body for child in ast.walk(statement)
                )
                if has_same_lookup_return and node.lineno < combined_line:
                    exact_package_returns.append(node)

            if exact_package_returns:
                early = min(exact_package_returns, key=lambda item: item.lineno)
                findings.append({
                    "line_number": early.lineno,
                    "end_line": early.end_lineno or early.lineno,
                    "severity": "medium",
                    "category": "correctness",
                    "title": "Imported submodule shadowed by package resolution",
                    "description": "The resolver returns the exact package before checking whether the imported name is a repository submodule. For `from package import module`, this can select package/__init__.py and hide package/module.py.",
                    "suggestion": "Check the combined package and imported-name module path before returning the package match.",
                    "rule_source": "python_ast",
                })
    return findings
