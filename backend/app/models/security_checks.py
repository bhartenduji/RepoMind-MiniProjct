"""AST checks return evidence, never execute inspected source."""
import ast

def scan_security(source):
    try: tree = ast.parse(source)
    except SyntaxError: return []
    aliases = {}
    for node in ast.walk(tree):
        if isinstance(node, ast.Import):
            aliases.update({a.asname or a.name: a.name for a in node.names})
        if isinstance(node, ast.ImportFrom):
            aliases.update({a.asname or a.name: (node.module or "") + "." + a.name for a in node.names})
    def name(node):
        if isinstance(node, ast.Name): return aliases.get(node.id, node.id)
        if isinstance(node, ast.Attribute): return name(node.value) + "." + node.attr
        return ""
    found = []
    for node in ast.walk(tree):
        title, suggestion = None, None
        if isinstance(node, ast.Call):
            fn = name(node.func)
            keywords = {k.arg: k.value for k in node.keywords}
            if fn in ("eval", "exec", "builtins.eval", "builtins.exec"):
                title, suggestion = "Dynamic code execution", "Replace executable strings with a bounded parser."
            if fn in ("pickle.load", "pickle.loads", "yaml.unsafe_load"):
                title, suggestion = "Unsafe deserialization", "Use a data-only format for untrusted input."
            if fn.startswith("subprocess.") and isinstance(keywords.get("shell"), ast.Constant) and keywords["shell"].value is True:
                title, suggestion = "Shell execution enabled", "Use an argument list with shell=False."
            options = keywords.get("options")
            flags = dict(keywords)
            if isinstance(options, ast.Dict):
                flags.update({k.value: v for k,v in zip(options.keys,options.values) if isinstance(k,ast.Constant)})
            if fn.endswith("decode") and any(isinstance(flags.get(k),ast.Constant) and flags[k].value is False for k in ("verify_signature","verify_exp")):
                title, suggestion = "JWT verification disabled", "Enable signature and expiration validation."
            if fn.endswith((".execute", ".executemany")) and node.args and isinstance(node.args[0], (ast.JoinedStr, ast.BinOp)):
                title, suggestion = "Dynamically constructed SQL", "Use parameter placeholders and separately bound values."
        if title:
            found.append({"line_number":node.lineno,"end_line":node.end_lineno,"severity":"high","category":"security","title":title,"description":ast.get_source_segment(source,node) or title,"suggestion":suggestion,"rule_source":"python_ast"})
    return found


def scan_correctness(source):
    from app.models.import_resolution_checks import scan_import_resolution
    return scan_import_resolution(source)
