"""Resolve Python imports by module identity, never arbitrary suffix matches."""
import ast
from pathlib import PurePosixPath

def resolve_python_imports(file_contents):
    modules = {}
    for path in file_contents:
        if not path.endswith(".py"): continue
        module = path[:-3].replace("/", ".")
        if module.endswith(".__init__"): module = module[:-9]
        aliases = [module]
        if module.startswith("src."): aliases.append(module[4:])
        for name in aliases: modules.setdefault(name, set()).add(path)
    edges = set()
    for path, content in file_contents.items():
        if not path.endswith(".py"): continue
        try: tree = ast.parse(content)
        except SyntaxError: continue
        package = path[:-3].replace("/", ".").split(".")[:-1]
        for node in ast.walk(tree):
            targets = []
            if isinstance(node, ast.Import): targets = [alias.name for alias in node.names]
            if isinstance(node, ast.ImportFrom):
                prefix = package[:len(package)-node.level+1] if node.level else []
                base = ".".join(prefix + ([node.module] if node.module else []))
                targets = [base] + [base + "." + alias.name if base else alias.name for alias in node.names]
            for target in targets:
                candidates = modules.get(target, set())
                if len(candidates) == 1:
                    dependency = next(iter(candidates))
                    if dependency != path: edges.add((path, dependency))
    return sorted(edges)
