import ast
import re
from typing import Optional, Any
from pydantic import BaseModel, Field


class ApiEndpoint(BaseModel):
    method: str  # GET, POST, PUT, DELETE, PATCH, etc.
    path: str
    handler_name: str
    file_path: str
    start_line: int
    end_line: int
    summary: Optional[str] = None
    docstring: Optional[str] = None
    parameters: list[str] = Field(default_factory=list)
    response_model: Optional[str] = None
    tags: list[str] = Field(default_factory=list)
    calls_services: list[str] = Field(default_factory=list)
    reads_writes_db: bool = False


class ApiRouteCatalog(BaseModel):
    endpoints: list[ApiEndpoint] = Field(default_factory=list)
    total_endpoints: int = 0
    methods_distribution: dict[str, int] = Field(default_factory=dict)
    tag_groups: dict[str, list[ApiEndpoint]] = Field(default_factory=dict)
    workflow_sequence_diagram: str = ""


class ApiRouteExtractor:
    """Extracts API endpoints and request handling workflows from Python AST (FastAPI, Flask, Django)."""

    HTTP_METHODS = {"get", "post", "put", "delete", "patch", "options", "head"}

    def extract_from_file(self, file_path: str, source_code: str) -> list[ApiEndpoint]:
        endpoints: list[ApiEndpoint] = []
        try:
            tree = ast.parse(source_code)
        except Exception:
            return endpoints

        # Check for router prefix definitions (e.g. router = APIRouter(prefix="/repositories"))
        prefix = ""
        for node in ast.walk(tree):
            if isinstance(node, ast.Assign):
                for target in node.targets:
                    if isinstance(target, ast.Name) and "router" in target.id.lower():
                        if isinstance(node.value, ast.Call):
                            for kw in node.value.keywords:
                                if kw.arg == "prefix" and isinstance(kw.value, ast.Constant):
                                    prefix = str(kw.value.value).rstrip("/")

        for node in ast.walk(tree):
            if isinstance(node, (ast.FunctionDef, ast.AsyncFunctionDef)):
                endpoint = self._inspect_function_route(node, file_path, prefix)
                if endpoint:
                    endpoints.append(endpoint)

        return endpoints

    def _inspect_function_route(
        self,
        node: ast.FunctionDef | ast.AsyncFunctionDef,
        file_path: str,
        router_prefix: str,
    ) -> Optional[ApiEndpoint]:
        for decorator in node.decorator_list:
            if not isinstance(decorator, ast.Call):
                continue

            func_node = decorator.func
            method = None

            # Pattern: @router.get(...) or @app.post(...)
            if isinstance(func_node, ast.Attribute) and func_node.attr.lower() in self.HTTP_METHODS:
                method = func_node.attr.upper()
            # Pattern: @api_view(["GET"])
            elif isinstance(func_node, ast.Name) and func_node.id == "api_view":
                if decorator.args and isinstance(decorator.args[0], ast.List):
                    method = ast.unparse(decorator.args[0].elts[0]).strip("'\"").upper()

            if not method:
                continue

            # Path extraction
            raw_path = "/"
            if decorator.args:
                if isinstance(decorator.args[0], ast.Constant) and isinstance(decorator.args[0].value, str):
                    raw_path = decorator.args[0].value

            full_path = f"{router_prefix}/{raw_path.lstrip('/')}".rstrip("/")
            if not full_path:
                full_path = "/"

            # Parameters
            params = []
            for arg in node.args.args:
                arg_name = arg.arg
                if arg_name not in ("self", "cls"):
                    ann = ast.unparse(arg.annotation) if arg.annotation and hasattr(ast, "unparse") else ""
                    params.append(f"{arg_name}: {ann}" if ann else arg_name)

            # Response model & tags
            resp_model = None
            tags: list[str] = []
            summary = None

            for kw in decorator.keywords:
                if kw.arg == "response_model" and hasattr(ast, "unparse"):
                    resp_model = ast.unparse(kw.value)
                elif kw.arg == "summary" and isinstance(kw.value, ast.Constant):
                    summary = str(kw.value.value)
                elif kw.arg == "tags" and isinstance(kw.value, ast.List):
                    for elt in kw.value.elts:
                        if isinstance(elt, ast.Constant):
                            tags.append(str(elt.value))

            # Detect if it reads/writes to database or invokes services
            calls_services = []
            reads_writes_db = False
            for child in ast.walk(node):
                if isinstance(child, ast.Call) and hasattr(ast, "unparse"):
                    call_str = ast.unparse(child.func).lower()
                    if any(term in call_str for term in ["session.", "db.", "execute(", "commit(", "query("]):
                        reads_writes_db = True
                    if any(term in call_str for term in ["service", "manager", "analyzer", "pipeline", "agent"]):
                        calls_services.append(ast.unparse(child.func))

            return ApiEndpoint(
                method=method,
                path=full_path,
                handler_name=node.name,
                file_path=file_path.replace("\\", "/"),
                start_line=node.lineno,
                end_line=getattr(node, "end_lineno", node.lineno),
                summary=summary,
                docstring=ast.get_docstring(node),
                parameters=params,
                response_model=resp_model,
                tags=tags,
                calls_services=list(set(calls_services))[:5],
                reads_writes_db=reads_writes_db,
            )

        return None

    def generate_workflow_sequence_diagram(self, endpoints: list[ApiEndpoint]) -> str:
        """Generates an illustrative Mermaid sequence diagram representing request execution flow."""
        if not endpoints:
            return "sequenceDiagram\n    Client->>Server: HTTP Request\n    Server-->>Client: HTTP 200 OK"

        # Find representative read and write endpoints
        get_ep = next((e for e in endpoints if e.method == "GET"), endpoints[0])
        post_ep = next((e for e in endpoints if e.method == "POST"), None)

        lines = [
            "sequenceDiagram",
            "    autonumber",
            "    actor Client as Client / Frontend",
            "    participant Gateway as FastAPI Router",
            "    participant Service as Intelligence Service",
            "    participant DB as Database / Graph Store",
            "",
            f"    Note over Client,Gateway: Example 1: Read Flow ({get_ep.method} {get_ep.path})",
            f"    Client->>Gateway: {get_ep.method} {get_ep.path}",
            f"    Gateway->>Gateway: Validate schema & dependencies ({get_ep.handler_name})",
            "    Gateway->>Service: Query domain state & graph records",
            "    Service->>DB: Fetch models / AST / vector entities",
            "    DB-->>Service: Return entity records",
            "    Service-->>Gateway: Transformed DTO response",
            "    Gateway-->>Client: 200 OK (JSON payload)",
        ]

        if post_ep:
            lines.extend([
                "",
                f"    Note over Client,Gateway: Example 2: Command/Mutation Flow ({post_ep.method} {post_ep.path})",
                f"    Client->>Gateway: {post_ep.method} {post_ep.path} (Payload)",
                "    Gateway->>Gateway: Authenticate & validate request body",
                "    Gateway->>Service: Dispatch async task / pipeline execution",
                "    Service->>DB: Persist updated models & relationships",
                "    DB-->>Service: Commit confirmed",
                "    Service-->>Gateway: Execution acknowledgment",
                "    Gateway-->>Client: 201 Created / 202 Accepted",
            ])

        return "\n".join(lines)

    def analyze_repository(self, file_contents: dict[str, str]) -> ApiRouteCatalog:
        all_endpoints: list[ApiEndpoint] = []
        for file_path, content in file_contents.items():
            if not file_path.endswith(".py"):
                continue
            eps = self.extract_from_file(file_path, content)
            all_endpoints.extend(eps)

        methods_dist: dict[str, int] = {}
        tags_dist: dict[str, list[ApiEndpoint]] = {}
        for ep in all_endpoints:
            methods_dist[ep.method] = methods_dist.get(ep.method, 0) + 1
            primary_tag = ep.tags[0] if ep.tags else "General"
            tags_dist.setdefault(primary_tag, []).append(ep)

        seq_diagram = self.generate_workflow_sequence_diagram(all_endpoints)

        return ApiRouteCatalog(
            endpoints=all_endpoints,
            total_endpoints=len(all_endpoints),
            methods_distribution=methods_dist,
            tag_groups=tags_dist,
            workflow_sequence_diagram=seq_diagram,
        )
