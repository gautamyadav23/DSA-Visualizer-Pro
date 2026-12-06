import os
import sys

sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..")))

from fastapi.testclient import TestClient
from main import app

client = TestClient(app)


def test_health_endpoint():
    res = client.get("/health")
    assert res.status_code == 200
    data = res.json()
    assert data["status"] == "ok"
    assert data["version"] == "2.0.0"
    assert isinstance(data["ai_configured"], bool)


def test_tc01_python_code_execution_with_enumerate_and_main():
    code = """
def main():
    arr = [12, 34, 54, 2, 3]
    for i, val in enumerate(arr):
        if val == 2:
            print(f"Found 2 at index {i}")
            break

if __name__ == "__main__":
    main()
"""
    res = client.post("/run", json={"code": code, "input_array": [], "algorithm": ""})
    assert res.status_code == 200
    data = res.json()
    assert "error" not in data
    assert "Found 2 at index 3" in data["console_output"]
    assert len(data["steps"]) >= 1


def test_tc02_syntax_error_detection():
    code = "def broken(:\n    pass\n"
    res = client.post("/run", json={"code": code, "input_array": [], "algorithm": ""})
    assert res.status_code == 200
    data = res.json()
    assert data["error_type"] == "SyntaxError"
    assert data["error_line"] == 1


def test_tc03_runtime_error_handling():
    code = """
def divide():
    x = 10 / 0
    return x
"""
    res = client.post("/run", json={"code": code, "input_array": [], "algorithm": ""})
    assert res.status_code == 200
    data = res.json()
    assert data["error_type"] == "ZeroDivisionError"
    assert data["error_line"] == 3


def test_tc04_tc05_bubble_sort_trace_and_sorting():
    code = """
def bubble_sort(arr):
    n = len(arr)
    for i in range(n):
        for j in range(0, n - i - 1):
            if arr.compare(j, j + 1):
                arr[j], arr[j+1] = arr[j+1], arr[j]
"""
    res = client.post("/run", json={"code": code, "input_array": [5, 3, 8, 1], "algorithm": "bubble_sort"})
    assert res.status_code == 200
    data = res.json()
    assert "error" not in data
    steps = data["steps"]
    assert len(steps) > 5
    assert steps[-1]["array"] == [1, 3, 5, 8]
    assert any(s.get("compare") is not None for s in steps)
    assert any(s.get("swap") is not None for s in steps)


def test_empty_code_validation():
    res = client.post("/run", json={"code": "   ", "input_array": [], "algorithm": ""})
    assert res.status_code == 200
    data = res.json()
    assert data["error_type"] == "ValidationError"


def test_sandbox_blocks_unsafe_imports_and_calls():
    for bad_code in [
        "import os\nprint(os.getcwd())",
        "from subprocess import run\nrun(['echo', 'hi'])",
        "eval('1 + 1')",
        "open('secret.txt', 'w')",
        "print((1).__class__.__base__)",
    ]:
        res = client.post("/run", json={"code": bad_code, "input_array": [], "algorithm": ""})
        assert res.status_code == 200
        data = res.json()
        assert data["error_type"] == "SandboxSecurityError"


def test_sandbox_allows_safe_dsa_stdlib():
    code = """
from collections import deque
import math

q = deque([1, 2, 3])
print(q.popleft(), math.isqrt(16))
"""
    res = client.post("/run", json={"code": code, "input_array": [], "algorithm": ""})
    assert res.status_code == 200
    data = res.json()
    assert "error" not in data
    assert "1 4" in data["console_output"]


def test_sandbox_infinite_loop_protection():
    code = """
while True:
    x = 1
"""
    res = client.post("/run", json={"code": code, "input_array": [], "algorithm": ""})
    assert res.status_code == 200
    data = res.json()
    assert data["error_type"] == "ExecutionLimitError"


def test_tc06_tc07_tc08_review_fallback_when_ai_unavailable(monkeypatch):
    monkeypatch.setenv("GEMINI_API_KEY", "")
    code = """
def bubble_sort(arr):
    n = len(arr)
    for i in range(n):
        for j in range(n - i - 1):
            if arr[j] > arr[j + 1]:
                arr[j], arr[j + 1] = arr[j + 1], arr[j]
"""
    res = client.post("/review", json={"code": code, "trace": []})
    assert res.status_code == 200
    data = res.json()
    assert "ai_fallback_notice" in data
    assert data["complexity"]["time"] == "O(n²)"
    assert data["optimization"]["current_algorithm"] == "Bubble Sort"
    assert "Tim Sort" in data["optimization"]["suggested_algorithm"]
    assert data["security"]["risk_level"] == "LOW"


def test_review_detects_security_issues_via_bandit(monkeypatch):
    monkeypatch.setenv("GEMINI_API_KEY", "")
    code = """
def run_expr(user_input):
    token = "hardcoded_secret_123"
    return eval(user_input), token
"""
    res = client.post("/review", json={"code": code, "trace": []})
    assert res.status_code == 200
    data = res.json()
    assert data["security"]["risk_level"] in {"MEDIUM", "HIGH"}
    assert len(data["security"]["findings"]) >= 1
    assert any(a["type"] == "security" for a in data["annotations"])


def test_input_builtin_uses_stdin_and_raises_eoferror_when_empty():
    code = """
name = input("Name: ")
age = int(input("Age: "))
print(f"Hello {name}, {age}")
"""
    res = client.post("/run", json={"code": code, "input_array": [], "algorithm": "", "stdin": "Gautam\n21"})
    assert res.status_code == 200
    data = res.json()
    assert "error" not in data
    assert "Hello Gautam, 21" in data["console_output"]

    res_empty = client.post("/run", json={"code": code, "input_array": [], "algorithm": "", "stdin": ""})
    assert res_empty.status_code == 200
    data_empty = res_empty.json()
    assert data_empty["error_type"] == "EOFError"
    assert "Name:" in data_empty["console_output"]


def test_websocket_interactive_input_loop():
    code = """
secret = 7
while True:
    guess = int(input("Enter guess: "))
    if guess < secret:
        print("Too low")
    elif guess > secret:
        print("Too high")
    else:
        print("Correct!")
        break
"""
    with client.websocket_connect("/ws/run") as ws:
        ws.send_json({"code": code, "stdin": ""})
        outputs = []
        guesses = iter(["3", "10", "7"])
        while True:
            msg = ws.receive_json()
            if msg["type"] == "stdout":
                outputs.append(msg["data"])
            elif msg["type"] == "input_request":
                ws.send_json({"type": "stdin", "value": next(guesses)})
            elif msg["type"] == "done":
                break
            elif msg["type"] == "error":
                raise AssertionError(f"Unexpected error: {msg}")
        joined = "".join(outputs)
        assert "Too low" in joined
        assert "Too high" in joined
        assert "Correct!" in joined


def test_python_classes_and_oop_work_in_sandbox():
    code = """
class Base:
    def __init__(self):
        self.stack = []

class Stack(Base):
    def __init__(self):
        super().__init__()

    def push(self, val):
        self.stack.append(val)
        print(val, "pushed into stack")

    def pop(self):
        if not self.stack:
            print("Stack Underflow!")
        else:
            print(self.stack.pop(), "popped from stack")

s = Stack()
s.push(10)
s.push(20)
s.pop()
"""
    res = client.post("/run", json={"code": code, "input_array": [], "algorithm": ""})
    assert res.status_code == 200
    data = res.json()
    assert "error" not in data
    assert "10 pushed into stack" in data["console_output"]
    assert "20 popped from stack" in data["console_output"]


def test_all_six_sorting_algorithms_sort_correctly():
    algos = {
        "selection_sort": """
def selection_sort(arr):
    n = len(arr)
    for i in range(n):
        min_idx = i
        for j in range(i + 1, n):
            if arr.compare(min_idx, j):
                min_idx = j
        if min_idx != i:
            arr[i], arr[min_idx] = arr[min_idx], arr[i]
""",
        "insertion_sort": """
def insertion_sort(arr):
    n = len(arr)
    for i in range(1, n):
        j = i
        while j > 0 and arr.compare(j - 1, j):
            arr[j - 1], arr[j] = arr[j], arr[j - 1]
            j -= 1
""",
        "quick_sort": """
def quick_sort(arr):
    recursive_quick(arr, 0, len(arr) - 1)

def recursive_quick(arr, low, high):
    if low < high:
        pi = partition(arr, low, high)
        recursive_quick(arr, low, pi - 1)
        recursive_quick(arr, pi + 1, high)

def partition(arr, low, high):
    pivot_idx = high
    i = low - 1
    for j in range(low, high):
        if arr.compare(pivot_idx, j):
            i += 1
            arr[i], arr[j] = arr[j], arr[i]
    arr[i + 1], arr[high] = arr[high], arr[i + 1]
    return i + 1
""",
        "merge_sort": """
def merge_sort(arr):
    merge_sort_range(arr, 0, len(arr) - 1)

def merge_sort_range(arr, left, right):
    if left < right:
        mid = (left + right) // 2
        merge_sort_range(arr, left, mid)
        merge_sort_range(arr, mid + 1, right)
        merge(arr, left, mid, right)

def merge(arr, left, mid, right):
    left_vals = [arr[i] for i in range(left, mid + 1)]
    right_vals = [arr[j] for j in range(mid + 1, right + 1)]
    i = j = 0
    k = left
    while i < len(left_vals) and j < len(right_vals):
        if left_vals[i] <= right_vals[j]:
            arr[k] = left_vals[i]
            i += 1
        else:
            arr[k] = right_vals[j]
            j += 1
        k += 1
    while i < len(left_vals):
        arr[k] = left_vals[i]
        i += 1
        k += 1
    while j < len(right_vals):
        arr[k] = right_vals[j]
        j += 1
        k += 1
""",
        "heap_sort": """
def heap_sort(arr):
    n = len(arr)
    for i in range(n // 2 - 1, -1, -1):
        heapify(arr, n, i)
    for i in range(n - 1, 0, -1):
        arr[0], arr[i] = arr[i], arr[0]
        heapify(arr, i, 0)

def heapify(arr, n, i):
    largest = i
    left = 2 * i + 1
    right = 2 * i + 2
    if left < n and arr.compare(left, largest):
        largest = left
    if right < n and arr.compare(right, largest):
        largest = right
    if largest != i:
        arr[i], arr[largest] = arr[largest], arr[i]
        heapify(arr, n, largest)
""",
    }
    for name, code in algos.items():
        res = client.post("/run", json={"code": code, "input_array": [41, 12, 63, 23, 90, 5], "algorithm": name})
        assert res.status_code == 200, name
        data = res.json()
        assert "error" not in data, f"{name}: {data}"
        assert data["steps"][-1]["array"] == [5, 12, 23, 41, 63, 90], name
