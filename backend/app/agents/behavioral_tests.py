"""Generate executable contracts without executing repository code on the host."""
import ast
import doctest
import itertools


def build_behavior_tests(source, target_file, selected=None, supplied=None, inline=False):
    tree = ast.parse(source)
    functions = [node for node in tree.body if isinstance(node, (ast.FunctionDef, ast.AsyncFunctionDef)) and (not selected or node.name == selected)]
    cases = list(supplied or [])
    provenance = ["user_contract"] * len(cases)
    # Only infer an expected value when the entire function is a literal return.
    # These assertions preserve existing behavior; they are not business requirements.
    for fn in functions:
        body = [n for n in fn.body if not (isinstance(n, ast.Expr) and isinstance(n.value, ast.Constant) and isinstance(n.value.value, str))]
        if len(body) != 1 or not isinstance(body[0], ast.Return):
            continue
        try:
            expected = ast.literal_eval(body[0].value)
        except (ValueError, TypeError):
            continue
        params = fn.args.posonlyargs + fn.args.args
        if fn.args.kwonlyargs or fn.args.vararg or fn.args.kwarg:
            continue
        choices = []
        for arg in params:
            annotation = ast.unparse(arg.annotation) if arg.annotation else ""
            choices.append({"int": [0, 1, -1], "float": [0.0, 1.5, -1.5], "str": ["", "sample"], "bool": [False, True], "list": [[], [1]]}.get(annotation, [None]))
        if any(not arg.annotation for arg in params):
            continue
        for args in itertools.islice(itertools.product(*choices), 8):
            cases.append({"function": fn.name, "args": list(args), "expected": expected})
            provenance.append("literal_return_characterization")
    documents = []
    for node in ast.walk(tree):
        if isinstance(node, (ast.FunctionDef, ast.AsyncFunctionDef, ast.ClassDef)) and (not selected or node.name == selected.split(".")[-1]):
            doc = ast.get_docstring(node) or ""
            if doctest.DocTestParser().get_examples(doc):
                documents.append((node.name, doc))
    if not cases and not documents:
        return [], {"behavioral_cases": 0, "doctest_contracts": 0, "limitations": ["Provide input/output contracts or docstring examples for functions with unknown expected behavior."]}
    lines = [
        "import importlib.util", "import sys", "import inspect", "import asyncio", "import doctest", "import builtins", "",
        "@pytest.fixture(scope='module')", "def target_module():",
        f"    path = Path({target_file!r}).resolve()",
        "    sys.path.insert(0, str(Path.cwd()))",
        "    sys.path.insert(0, str(Path.cwd() / 'src'))",
        "    parts = list(path.relative_to(Path.cwd()).with_suffix('').parts)",
        "    if parts[0] == 'src': parts = parts[1:]",
        "    if parts[-1] == '__init__': parts = parts[:-1]",
        "    name = '.'.join(parts) if all(part.isidentifier() for part in parts) else 'repomind_target'",
        "    spec = importlib.util.spec_from_file_location(name, path)",
        "    module = importlib.util.module_from_spec(spec)",
        "    sys.modules[name] = module", ("    exec(compile(SOURCE, str(path), 'exec'), module.__dict__)" if inline else "    spec.loader.exec_module(module)"), "    return module", "",
    ]
    for index, case in enumerate(cases):
        function = case.get("function") or selected
        if not function or any(not part.isidentifier() or part.startswith("__") for part in function.split(".")):
            raise ValueError("Each behavior case must specify a valid function name")
        if ("expected" in case) == ("raises" in case):
            raise ValueError("Each behavior case needs exactly one of expected or raises")
        if not isinstance(case.get("args", []), list) or not isinstance(case.get("kwargs", {}), dict):
            raise ValueError("args must be an array and kwargs must be an object")
        if not isinstance(case.get("constructor_args", []), list) or not isinstance(case.get("constructor_kwargs", {}), dict):
            raise ValueError("Constructor arguments must use arrays and objects")
        exception = case.get("raises")
        if exception:
            import builtins
            cls = getattr(builtins, exception, None)
            if not isinstance(cls, type) or not issubclass(cls, Exception):
                raise ValueError("raises must name a built-in Exception class")
        lines += [f"def test_behavior_{index}(target_module):", f"    # Oracle: {provenance[index]}", "    target = target_module"]
        parts = function.split(".")
        for part in parts[:-1]:
            lines.append(f"    target = getattr(target, {part!r})")
        if len(parts) > 1:
            lines.append(f"    if inspect.isclass(target): target = target(*{case.get('constructor_args', [])!r}, **{case.get('constructor_kwargs', {})!r})")
        lines += [f"    function = getattr(target, {parts[-1]!r})", "    def invoke():", f"        result = function(*{case.get('args', [])!r}, **{case.get('kwargs', {})!r})", "        return asyncio.run(result) if inspect.isawaitable(result) else result"]
        if exception:
            lines += [f"    with pytest.raises({exception}):", "        invoke()"]
        else:
            lines += [f"    assert invoke() == {case['expected']!r}"]
        lines.append("")
    for index, (name, doc) in enumerate(documents):
        lines += [f"def test_documented_behavior_{index}(target_module):", f"    test = doctest.DocTestParser().get_doctest({doc!r}, vars(target_module).copy(), {name!r}, {target_file!r}, 0)", "    runner = doctest.DocTestRunner()", "    result = runner.run(test)", "    assert result.attempted > 0 and result.failed == 0", ""]
    return lines, {"behavioral_cases": len(cases), "doctest_contracts": len(documents), "oracle_sources": sorted(set(provenance + (["docstring_contract"] if documents else []))), "limitations": ["Characterization assertions preserve existing literal-return behavior; domain correctness requires supplied contracts.", "Repository dependencies must be installed in the sandbox image."]}
