class ExecutionLimitError(RuntimeError):
    """Raised when traced execution exceeds allowed steps or runtime."""


class ObservableArray:
    """Array wrapper that records element accesses, comparisons, and writes for visualization."""

    def __init__(self, arr, max_steps: int = 5000):
        self.arr = list(arr)
        self.max_steps = max_steps
        self.steps = [{
            "array": self.arr.copy(),
            "swap": None,
            "compare": None,
            "line": None,
        }]

    def _check_limit(self):
        if len(self.steps) >= self.max_steps:
            raise ExecutionLimitError(
                f"Execution exceeded maximum trace limit of {self.max_steps} steps (possible infinite loop)."
            )

    def __getitem__(self, index):
        return self.arr[index]

    def __setitem__(self, index, value):
        self._check_limit()
        self.arr[index] = value
        self.steps.append({
            "array": self.arr.copy(),
            "swap": index,
            "compare": None,
            "line": None,
        })

    def compare(self, i, j):
        self._check_limit()
        self.steps.append({
            "array": self.arr.copy(),
            "swap": None,
            "compare": [i, j],
            "line": None,
        })
        return self.arr[i] > self.arr[j]

    def __len__(self):
        return len(self.arr)

    def __iter__(self):
        return iter(self.arr)

    def __repr__(self):
        return repr(self.arr)

    def get_steps(self):
        return self.steps
