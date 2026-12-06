import ast
import builtins
import inspect
import io
import queue
import sys
import threading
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


_SAFE_DUNDER_ATTRS = frozenset({
    "__init__",
    "__str__",
    "__repr__",
    "__len__",
    "__iter__",
    "__next__",
    "__eq__",
    "__ne__",
    "__lt__",
    "__le__",
    "__gt__",
    "__ge__",
    "__hash__",
    "__contains__",
})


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
            if (
                node.attr.startswith("__")
                and node.attr.endswith("__")
                and node.attr not in _SAFE_DUNDER_ATTRS
            ):
                raise SandboxSecurityError(
                    f"Access to dunder attribute '{node.attr}' is blocked in the sandbox.",
                    node.lineno,
                )


def _make_safe_input(stdin_text: str, captured_output: io.StringIO):
    """Create a non-blocking input() function backed by user-provided stdin lines."""
    lines = iter(stdin_text.splitlines())

    def safe_input(prompt: str = "") -> str:
        if prompt:
            captured_output.write(str(prompt))
        try:
            val = next(lines)
        except StopIteration as exc:
            raise EOFError(
                "Program called input() without enough lines in Standard Input (stdin). "
                "Add input lines in the Terminal Console 'Program Input (stdin)' box and click Run."
            ) from exc
        captured_output.write(f"{val}\n")
        return val

    return safe_input


def _build_safe_scope(stdin_text: str = "", captured_output: io.StringIO | None = None) -> dict:
    """Create a restricted execution global scope with safe DSA builtins."""
    safe_builtins = {
        "__build_class__": builtins.__build_class__,
        "object": object,
        "super": super,
        "property": property,
        "staticmethod": staticmethod,
        "classmethod": classmethod,
        "print": print,
        "input": _make_safe_input(stdin_text, captured_output or io.StringIO()),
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
        "repr": repr,
        "hash": hash,
        "id": id,
        "slice": slice,
        "iter": iter,
        "next": next,
        "isinstance": isinstance,
        "issubclass": issubclass,
        "hasattr": hasattr,
        "type": type,
        "ValueError": ValueError,
        "IndexError": IndexError,
        "KeyError": KeyError,
        "AttributeError": AttributeError,
        "ZeroDivisionError": ZeroDivisionError,
        "TypeError": TypeError,
        "RuntimeError": RuntimeError,
        "StopIteration": StopIteration,
        "NotImplementedError": NotImplementedError,
        "AssertionError": AssertionError,
        "LookupError": LookupError,
        "EOFError": EOFError,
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


def execute_user_code(user_code: str, input_array: list, algorithm: str, stdin: str = "") -> dict:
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

        exec_scope = _build_safe_scope(stdin, captured_output)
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


class _CallbackStream:
    """File-like stdout stream that forwards writes immediately to an event callback."""

    def __init__(self, emit_event):
        self._emit = emit_event
        self._buf = io.StringIO()

    def write(self, text: str) -> int:
        if text:
            self._buf.write(text)
            self._emit({"type": "stdout", "data": text})
        return len(text)

    def flush(self) -> None:
        pass

    def getvalue(self) -> str:
        return self._buf.getvalue()


def execute_user_code_interactive(
    user_code: str,
    stdin: str,
    stdin_queue: queue.Queue,
    emit_event,
    cancel_event: threading.Event,
) -> None:
    """Execute user Python code in IDE mode with live stdout streaming and interactive input()."""
    if not user_code or not user_code.strip():
        emit_event({
            "type": "error",
            "error": "Code cannot be empty. Please write a Python program before running.",
            "error_line": None,
            "error_type": "ValidationError",
        })
        emit_event({"type": "done"})
        return

    stream = _CallbackStream(emit_event)
    old_stdout = sys.stdout
    prefilled_lines = iter(stdin.splitlines())
    turn_start = time.monotonic()
    turn_steps = 0

    def interactive_input(prompt: str = "") -> str:
        nonlocal turn_start, turn_steps
        if prompt:
            stream.write(str(prompt))
        try:
            val = next(prefilled_lines)
            stream.write(f"{val}\n")
            turn_start = time.monotonic()
            turn_steps = 0
            return val
        except StopIteration:
            pass

        emit_event({"type": "input_request", "prompt": str(prompt)})
        wait_deadline = time.monotonic() + 300.0
        while not cancel_event.is_set():
            if time.monotonic() > wait_deadline:
                raise TimeoutError("Timed out waiting for terminal input.")
            try:
                val = stdin_queue.get(timeout=0.1)
                if val is None:
                    raise InterruptedError("Execution stopped by user.")
                stream.write(f"{val}\n")
                turn_start = time.monotonic()
                turn_steps = 0
                return str(val)
            except queue.Empty:
                continue
        raise InterruptedError("Execution stopped by user.")

    def trace_interactive(frame, event, arg):
        nonlocal turn_steps
        if cancel_event.is_set():
            raise InterruptedError("Execution stopped by user.")
        if event == "line" and frame.f_code.co_filename == "<string>":
            turn_steps += 1
            if turn_steps > MAX_TRACE_STEPS:
                raise ExecutionLimitError(
                    f"Execution exceeded {MAX_TRACE_STEPS} steps without waiting for input (possible infinite loop)."
                )
            if time.monotonic() - turn_start > MAX_EXECUTION_SECONDS:
                raise ExecutionLimitError(
                    f"Execution timed out after {MAX_EXECUTION_SECONDS:.1f}s (possible infinite loop)."
                )
        return trace_interactive

    try:
        tree = ast.parse(user_code)
        _validate_code_ast(tree)

        exec_scope = _build_safe_scope(stdin, stream)
        exec_scope["__builtins__"]["input"] = interactive_input
        sys.stdout = stream

        has_top_level = _has_top_level_execution(tree)
        sys.settrace(trace_interactive)
        exec(compile(tree, "<string>", "exec"), exec_scope)

        if not has_top_level:
            fns = [n.name for n in tree.body if isinstance(n, ast.FunctionDef)]
            if fns and fns[-1] in exec_scope:
                fn = exec_scope[fns[-1]]
                if len(inspect.signature(fn).parameters) == 0:
                    fn()

    except SyntaxError as e:
        emit_event({"type": "error", "error": str(e), "error_line": e.lineno, "error_type": "SyntaxError"})
    except SandboxSecurityError as e:
        emit_event({"type": "error", "error": str(e), "error_line": e.lineno, "error_type": "SandboxSecurityError"})
    except InterruptedError as e:
        emit_event({"type": "error", "error": str(e), "error_line": _extract_user_line(e), "error_type": "Stopped"})
    except ExecutionLimitError as e:
        emit_event({"type": "error", "error": str(e), "error_line": _extract_user_line(e), "error_type": "ExecutionLimitError"})
    except Exception as e:
        emit_event({"type": "error", "error": str(e), "error_line": _extract_user_line(e), "error_type": type(e).__name__})
    finally:
        sys.settrace(None)
        sys.stdout = old_stdout
        emit_event({"type": "done"})
