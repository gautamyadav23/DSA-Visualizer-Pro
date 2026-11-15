import ast
import inspect
import io
import sys
import time
import traceback
from observable_array import ExecutionLimitError, ObservableArray

MAX_TRACE_STEPS = 5000
MAX_EXECUTION_SECONDS = 3.0

_ALLOWED_MODULES = frozenset({
    "math",
    "collections",
    "heapq",
    "bisect",
    "itertools",
    "functools",
    "random",
    "string",
    "typing",
})

_BLOCKED_CALLS = frozenset({
    "eval",
    "exec",
    "compile",
    "open",
    "__import__",
    "globals",
    "locals",
    "vars",
    "dir",
    "getattr",
    "setattr",
    "delattr",
    "input",
    "breakpoint",
    "exit",
    "quit",
})


class SandboxSecurityError(PermissionError):
    """Raised when submitted code violates sandbox AST restrictions."""

    def __init__(self, message: str, lineno: int | None = None):
        super().__init__(message)
        self.lineno = lineno


def _safe_import(name, globals=None, locals=None, fromlist=(), level=0):
    """Restrict imports to a small set of safe pure-Python DSA modules."""
    root_module = name.split(".")[0]
    if root_module not in _ALLOWED_MODULES:
        raise SandboxSecurityError(
            f"Import of module '{name}' is restricted in the sandbox. "
            f"Allowed modules: {', '.join(sorted(_ALLOWED_MODULES))}."
        )
    return __import__(name, globals, locals, fromlist, level)


def _validate_code_ast(tree: ast.AST) -> None:
    """Inspect user AST to block unsafe imports, calls, and dunder attribute access."""
    for node in ast.walk(tree):
        if isinstance(node, ast.Import):
            for alias in node.names:
                root = alias.name.split(".")[0]
                if root not in _ALLOWED_MODULES:
                    raise SandboxSecurityError(
                        f"Import '{alias.name}' is not permitted in the sandbox.",
                        node.lineno,
                    )
        elif isinstance(node, ast.ImportFrom):
            mod = (node.module or "").split(".")[0]
            if mod not in _ALLOWED_MODULES:
                raise SandboxSecurityError(
                    f"Import from '{node.module}' is not permitted in the sandbox.",
                    node.lineno,
                )
        elif isinstance(node, ast.Call) and isinstance(node.func, ast.Name):
            if node.func.id in _BLOCKED_CALLS:
                raise SandboxSecurityError(
                    f"Call to '{node.func.id}()' is blocked in the sandbox.",
                    node.lineno,
                )
        elif isinstance(node, ast.Attribute):
            if node.attr.startswith("__") and node.attr.endswith("__"):
                raise SandboxSecurityError(
                    f"Access to dunder attribute '{node.attr}' is blocked in the sandbox.",
                    node.lineno,
                )


def _build_safe_scope() -> dict:
    """Create a restricted execution global scope with safe DSA builtins."""
    safe_builtins = {
        "print": print,
        "len": len,
        "range": range,
        "enumerate": enumerate,
        "zip": zip,
        "sorted": sorted,
        "reversed": reversed,
        "sum": sum,
        "any": any,
        "all": all,
        "int": int,
        "float": float,
        "str": str,
        "bool": bool,
        "list": list,
        "dict": dict,
        "set": set,
        "tuple": tuple,
        "map": map,
        "filter": filter,
        "min": min,
        "max": max,
        "abs": abs,
        "round": round,
        "pow": pow,
        "divmod": divmod,
        "chr": chr,
        "ord": ord,
        "isinstance": isinstance,
        "type": type,
        "ValueError": ValueError,
        "IndexError": IndexError,
        "KeyError": KeyError,
        "ZeroDivisionError": ZeroDivisionError,
        "TypeError": TypeError,
        "RuntimeError": RuntimeError,
        "Exception": Exception,
        "__import__": _safe_import,
    }
    return {
        "__name__": "__main__",
        "__builtins__": safe_builtins,
    }


def _has_top_level_execution(tree: ast.Module) -> bool:
    """Check whether module body already invokes logic at top level (e.g. if __name__ == '__main__' or calls)."""
    for node in tree.body:
        if isinstance(node, (ast.If, ast.For, ast.While, ast.With, ast.Try)):
            return True
        if isinstance(node, ast.Expr) and isinstance(node.value, ast.Call):
            return True
    return False


def execute_user_code(user_code: str, input_array: list, algorithm: str) -> dict:
    """Compile, validate, and execute user Python code under step/time tracing limits."""
    if not user_code or not user_code.strip():
        return {
            "error": "Code cannot be empty. Please write a Python program before running.",
            "error_line": None,
            "error_type": "ValidationError",
            "console_output": "",
        }

    captured_output = io.StringIO()
    old_stdout = sys.stdout

    try:
        tree = ast.parse(user_code)
        _validate_code_ast(tree)

        observable_arr = ObservableArray(input_array, max_steps=MAX_TRACE_STEPS)
        start_time = time.monotonic()

        def trace_lines(frame, event, arg):
            if event == "line" and frame.f_code.co_filename == "<string>":
                if time.monotonic() - start_time > MAX_EXECUTION_SECONDS:
                    raise ExecutionLimitError(
                        f"Execution timed out after {MAX_EXECUTION_SECONDS:.1f}s (possible infinite loop)."
                    )
                observable_arr._check_limit()
                vars_snapshot = {
                    k: v
                    for k, v in frame.f_locals.items()
                    if isinstance(v, (int, float, str, bool))
                }
                observable_arr.steps.append({
                    "array": observable_arr.arr.copy(),
                    "swap": None,
                    "compare": None,
                    "line": frame.f_lineno,
                    "variables": vars_snapshot,
                })
            return trace_lines

        exec_scope = _build_safe_scope()
        sys.stdout = captured_output

        # Trace top-level execution in IDE mode if top-level statements exist
        has_top_level = _has_top_level_execution(tree)
        if not algorithm and has_top_level:
            sys.settrace(trace_lines)
            exec(compile(tree, "<string>", "exec"), exec_scope)
            return {
                "steps": observable_arr.get_steps(),
                "console_output": captured_output.getvalue(),
            }

        exec(compile(tree, "<string>", "exec"), exec_scope)

        actual_algo_name = algorithm
        if not actual_algo_name or actual_algo_name not in exec_scope:
            fns = [n.name for n in tree.body if isinstance(n, ast.FunctionDef)]
            if fns:
                actual_algo_name = fns[-1]

        if not actual_algo_name or actual_algo_name not in exec_scope:
            return {
                "steps": observable_arr.get_steps(),
                "console_output": captured_output.getvalue(),
            } if not algorithm else {
                "error": "Entry function could not be auto-detected. Please define a function.",
                "error_line": None,
                "error_type": "EntryPointError",
                "console_output": captured_output.getvalue(),
            }

        algo_function = exec_scope[actual_algo_name]
        sig = inspect.signature(algo_function)
        params = list(sig.parameters.values())

        sys.settrace(trace_lines)
        if len(params) == 0:
            algo_function()
        else:
            algo_function(observable_arr)

        return {
            "steps": observable_arr.get_steps(),
            "console_output": captured_output.getvalue(),
        }

    except SyntaxError as e:
        return {
            "error": str(e),
            "error_line": e.lineno,
            "error_type": "SyntaxError",
            "console_output": captured_output.getvalue(),
        }
    except SandboxSecurityError as e:
        return {
            "error": str(e),
            "error_line": e.lineno,
            "error_type": "SandboxSecurityError",
            "console_output": captured_output.getvalue(),
        }
    except ExecutionLimitError as e:
        error_line = _extract_user_line(e)
        return {
            "error": str(e),
            "error_line": error_line,
            "error_type": "ExecutionLimitError",
            "console_output": captured_output.getvalue(),
        }
    except Exception as e:
        return {
            "error": str(e),
            "error_line": _extract_user_line(e),
            "error_type": type(e).__name__,
            "console_output": captured_output.getvalue(),
        }
    finally:
        sys.settrace(None)
        sys.stdout = old_stdout


def _extract_user_line(exc: Exception) -> int | None:
    """Return the innermost line number inside user code (<string>) from a traceback."""
    tb = traceback.extract_tb(exc.__traceback__)
    for frame in reversed(tb):
        if frame.filename == "<string>":
            return frame.lineno
    return None
