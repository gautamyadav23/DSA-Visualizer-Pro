import React, { useState, useEffect, useRef, useCallback } from 'react';
import Editor from '@monaco-editor/react';
import usePlayback from './hooks/usePlayback';

// Visualizer imports
import SortingVisualizer from './components/visualizers/SortingVisualizer';
import StackVisualizer from './components/visualizers/StackVisualizer';
import QueueVisualizer from './components/visualizers/QueueVisualizer';
import LinkedListVisualizer from './components/visualizers/LinkedListVisualizer';
import TreeVisualizer from './components/visualizers/TreeVisualizer';
import GraphVisualizer from './components/visualizers/GraphVisualizer';
import MatrixVisualizer from './components/visualizers/MatrixVisualizer';
import ReviewPanel from './ai-review/ReviewPanel';
import './ai-review/annotation-styles.css';

const API_BASE_URL = import.meta.env.VITE_API_URL || (import.meta.env.PROD ? '/api' : 'http://127.0.0.1:8000');
const WS_BASE_URL = API_BASE_URL.startsWith('http')
  ? API_BASE_URL.replace(/^http/i, 'ws')
  : `${window.location.protocol === 'https:' ? 'wss:' : 'ws:'}//${window.location.host}${API_BASE_URL}`;

const SPEED_PRESETS = [
  { label: '0.5x', delay: 600 },
  { label: '1x', delay: 300 },
  { label: '2x', delay: 150 },
  { label: '4x', delay: 75 },
];

const ALGO_INFO = {
  bubble_sort: {
    name: 'Bubble Sort',
    best: 'O(n)',
    avg: 'O(n²)',
    worst: 'O(n²)',
    space: 'O(1)',
    summary: 'Repeatedly compares adjacent pairs and swaps them if out of order, bubbling the largest element to the end each pass.',
  },
  selection_sort: {
    name: 'Selection Sort',
    best: 'O(n²)',
    avg: 'O(n²)',
    worst: 'O(n²)',
    space: 'O(1)',
    summary: 'Finds the minimum element from the unsorted suffix in each pass and swaps it into its sorted position.',
  },
  insertion_sort: {
    name: 'Insertion Sort',
    best: 'O(n)',
    avg: 'O(n²)',
    worst: 'O(n²)',
    space: 'O(1)',
    summary: 'Builds the sorted prefix one item at a time by shifting larger elements right until the current item fits.',
  },
  merge_sort: {
    name: 'Merge Sort',
    best: 'O(n log n)',
    avg: 'O(n log n)',
    worst: 'O(n log n)',
    space: 'O(n)',
    summary: 'Divide-and-conquer: splits the array into halves recursively, sorts each half, and merges them back in order.',
  },
  quick_sort: {
    name: 'Quick Sort',
    best: 'O(n log n)',
    avg: 'O(n log n)',
    worst: 'O(n²)',
    space: 'O(log n)',
    summary: 'Partitions elements around a pivot so smaller values move left and larger values move right, then sorts both sides.',
  },
  heap_sort: {
    name: 'Heap Sort',
    best: 'O(n log n)',
    avg: 'O(n log n)',
    worst: 'O(n log n)',
    space: 'O(1)',
    summary: 'Builds a max-heap and repeatedly extracts the maximum root to the end of the array.',
  },
};

const IDE_SNIPPETS = {
  linear_search: `# DSA Visualizer Playground
# Linear Search example

def main():
    print("Welcome to the DSA Playground!")
    arr = [12, 34, 54, 2, 3]
    target = 2

    found = False
    for i, val in enumerate(arr):
        if val == target:
            print(f"Found {target} at index {i}")
            found = True
            break

    if not found:
        print(f"{target} not found")

if __name__ == "__main__":
    main()`,
  binary_search: `# Binary Search on a sorted list (O(log n))

def binary_search(arr, target):
    low, high = 0, len(arr) - 1
    while low <= high:
        mid = (low + high) // 2
        if arr[mid] == target:
            return mid
        elif arr[mid] < target:
            low = mid + 1
        else:
            high = mid - 1
    return -1

def main():
    nums = [2, 5, 8, 12, 16, 23, 38, 56, 72]
    target = 23
    idx = binary_search(nums, target)
    print(f"Target {target} found at index: {idx}")

if __name__ == "__main__":
    main()`,
  bfs_graph: `# Breadth-First Search (BFS) using collections.deque
from collections import deque

def bfs(graph, start):
    visited = set([start])
    queue = deque([start])
    order = []
    while queue:
        node = queue.popleft()
        order.append(node)
        for neighbor in graph.get(node, []):
            if neighbor not in visited:
                visited.add(neighbor)
                queue.append(neighbor)
    return order

def main():
    graph = {
        "A": ["B", "C"],
        "B": ["D", "E"],
        "C": ["F"],
        "D": [],
        "E": ["F"],
        "F": [],
    }
    print("BFS Traversal:", bfs(graph, "A"))

if __name__ == "__main__":
    main()`,
  security_demo: `# Demo: Security & Complexity Review Test
# Click "Analyse with AI" to test Bandit + Ruff + Complexity detection

def check_secret(user_input):
    api_token = "hardcoded_demo_token_123"
    result = eval(user_input)
    return result, api_token

print("Ready for AI Security & Complexity Review")`,
};

/* -------------------- ALGORITHM TEMPLATES -------------------- */
const ALGO_TEMPLATES = {
  bubble_sort: `def bubble_sort(arr):
    n = len(arr)
    for i in range(n):
        for j in range(0, n - i - 1):
            # Check if adjacent elements need swapping
            if arr.compare(j, j + 1):
                arr[j], arr[j+1] = arr[j+1], arr[j]`,

  selection_sort: `def selection_sort(arr):
    n = len(arr)
    for i in range(n):
        min_idx = i
        for j in range(i + 1, n):
            # Look for the minimum value dynamically
            if arr.compare(min_idx, j):
                min_idx = j
        # Perform persistent swap if found
        if min_idx != i:
            arr[i], arr[min_idx] = arr[min_idx], arr[i]`,

  insertion_sort: `def insertion_sort(arr):
    n = len(arr)
    for i in range(1, n):
        j = i
        while j > 0 and arr.compare(j-1, j):
            arr[j-1], arr[j] = arr[j], arr[j-1]
            j -= 1`,

  quick_sort: `def quick_sort(arr):
    # Entry wrapper for auto-detect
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
    arr[i+1], arr[high] = arr[high], arr[i+1]
    return i + 1`,

  merge_sort: `def merge_sort(arr):
    # In-place merge sort using ObservableArray
    merge_sort_range(arr, 0, len(arr) - 1)

def merge_sort_range(arr, left, right):
    if left < right:
        mid = (left + right) // 2
        merge_sort_range(arr, left, mid)
        merge_sort_range(arr, mid + 1, right)
        merge(arr, left, mid, right)

def merge(arr, left, mid, right):
    # Copy values to temp arrays
    left_vals = [arr[i] for i in range(left, mid + 1)]
    right_vals = [arr[j] for j in range(mid + 1, right + 1)]
    i = 0
    j = 0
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
        k += 1`,

  heap_sort: `def heap_sort(arr):
    n = len(arr)
    # Build max heap
    for i in range(n // 2 - 1, -1, -1):
        heapify(arr, n, i)
    # Extract elements one by one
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
        heapify(arr, n, largest)`
};

const DEFAULT_PLAYGROUND_CODE = `# DSA Visualizer Playground
# Write your custom Python code here and click "Run" or "Analyse with AI"

def main():
    print("Welcome to the DSA Playground!")
    
    # Example: Linear search
    arr = [12, 34, 54, 2, 3]
    target = 2
    
    found = False
    for i, val in enumerate(arr):
        if val == target:
            print(f"Found {target} at index {i}")
            found = True
            break
            
    if not found:
        print(f"{target} not found")

if __name__ == "__main__":
    main()
`;

export default function App() {
  const [isDarkMode, setIsDarkMode] = useState(() => {
    const saved = localStorage.getItem('theme');
    return saved === 'dark' || (!saved && window.matchMedia('(prefers-color-scheme: dark)').matches);
  });

  useEffect(() => {
    if (isDarkMode) {
      document.body.classList.add('dark');
      localStorage.setItem('theme', 'dark');
    } else {
      document.body.classList.remove('dark');
      localStorage.setItem('theme', 'light');
    }
  }, [isDarkMode]);

  const [mode, setMode] = useState('ide');
  const [ideCode, setIdeCode] = useState(DEFAULT_PLAYGROUND_CODE);
  const [activeRightTab, setActiveRightTab] = useState('console');
  const [reviewLoading, setReviewLoading] = useState(false);
  const [reviewReport, setReviewReport] = useState(null);
  const [reviewError, setReviewError] = useState(null);
  const [backendStatus, setBackendStatus] = useState('checking'); // 'online' | 'offline' | 'checking'
  const [ideSnippet, setIdeSnippet] = useState('linear_search');
  const [stdinInput, setStdinInput] = useState('');
  const [isRunningIde, setIsRunningIde] = useState(false);
  const [waitingInputPrompt, setWaitingInputPrompt] = useState(null);
  const [terminalInputValue, setTerminalInputValue] = useState('');
  const wsRef = useRef(null);
  const terminalInputRef = useRef(null);

  const [algorithm, setAlgorithm] = useState('bubble_sort');
  const [editorValue, setEditorValue] = useState(DEFAULT_PLAYGROUND_CODE);
  const [arrayInputValue, setArrayInputValue] = useState('5,3,8,1');
  const [arrayInput, setArrayInput] = useState([5, 3, 8, 1]);

  // Local state for non-editor structures
  // Stack
  const [stack, setStack] = useState([]);
  const [stackValue, setStackValue] = useState('');
  const [poppingIndex, setPoppingIndex] = useState(null);
  const [newStackIndex, setNewStackIndex] = useState(null);
  const [isAnimatingStack, setIsAnimatingStack] = useState(false);

  // Queue
  const [queue, setQueue] = useState([]);
  const [queueValue, setQueueValue] = useState('');
  const [dequeueIndex, setDequeueIndex] = useState(null);
  const [newQueueIndex, setNewQueueIndex] = useState(null);
  const [isAnimatingQueue, setIsAnimatingQueue] = useState(false);

  // Linked List
  const [linkedList, setLinkedList] = useState([]);
  const [llValue, setLlValue] = useState('');
  const [llStatus, setLlStatus] = useState('-');

  // Binary Search Tree
  const [tree, setTree] = useState(null);
  const [treeValue, setTreeValue] = useState('');
  const [treeStatus, setTreeStatus] = useState('-');

  // Graph
  const [graph, setGraph] = useState({});
  const [graphNodes, setGraphNodes] = useState([]);
  const [nodeValue, setNodeValue] = useState('');
  const [edgeFrom, setEdgeFrom] = useState('');
  const [edgeTo, setEdgeTo] = useState('');
  const [graphStatus, setGraphStatus] = useState('-');

  // Matrix
  const [matrix, setMatrix] = useState([
    [1, 2, 3],
    [4, 5, 6],
    [7, 8, 9]
  ]);
  const [matrixRows, setMatrixRows] = useState(3);
  const [matrixCols, setMatrixCols] = useState(3);
  const [matrixInputValue, setMatrixInputValue] = useState('');
  const [matrixStatus, setMatrixStatus] = useState('Matrix initialized (3x3).');

  // Console and Errors
  const [consoleOutput, setConsoleOutput] = useState('');
  const [consoleVisible, setConsoleVisible] = useState(false);
  const [errorToast, setErrorToast] = useState(null);

  // Monaco editor instance states
  const editorRef = useRef(null);
  const monacoRef = useRef(null);
  const decorationsRef = useRef([]);
  const errorDecorationsRef = useRef([]);

  // AI Annotation state
  const aiAnnotationsRef = useRef({});       // line -> annotation map for hover
  const aiDecorationsRef = useRef([]);       // Monaco decoration IDs
  const hoverProviderRef = useRef(null);     // disposable hover provider
  const [reviewSubTab, setReviewSubTab] = useState('review');
  const [copyFeedback, setCopyFeedback] = useState(false);

  // Load playback engine hook
  const playback = usePlayback(300);

  // Periodically check backend health
  useEffect(() => {
    let active = true;
    const checkHealth = async () => {
      try {
        const res = await fetch(`${API_BASE_URL}/health`);
        if (active) setBackendStatus(res.ok ? 'online' : 'offline');
      } catch {
        if (active) setBackendStatus('offline');
      }
    };
    checkHealth();
    const id = setInterval(checkHealth, 15000);
    return () => {
      active = false;
      clearInterval(id);
    };
  }, []);

  // Load IDE starter snippet
  const handleIdeSnippetChange = (key) => {
    setIdeSnippet(key);
    const snippet = IDE_SNIPPETS[key];
    if (snippet) {
      setIdeCode(snippet);
      setEditorValue(snippet);
      if (editorRef.current) {
        editorRef.current.setValue(snippet);
      }
      clearEditorErrors();
      clearAiAnnotations();
    }
  };

  // Randomize sorting input array
  const handleRandomizeArray = () => {
    const len = 7;
    const randomArr = Array.from({ length: len }, () => Math.floor(Math.random() * 85) + 10);
    setArrayInputValue(randomArr.join(','));
    setArrayInput(randomArr);
    playback.stop();
  };

  // Sync editor values when template changes
  const handleTemplateChange = (key) => {
    setAlgorithm(key);
    if (ALGO_TEMPLATES[key]) {
      setEditorValue(ALGO_TEMPLATES[key]);
      if (editorRef.current) {
        editorRef.current.setValue(ALGO_TEMPLATES[key]);
      }
    }
    playback.stop();
    clearEditorErrors();
  };

  // Switch modes
  const handleModeChange = (newMode) => {
    // Save current IDE code if we are in IDE mode
    if (mode === 'ide' && editorRef.current) {
      setIdeCode(editorRef.current.getValue());
    }
    if (isRunningIde) {
      stopIdeExecution();
    }

    setMode(newMode);
    playback.stop();
    clearEditorErrors();
    clearAiAnnotations();
    setConsoleOutput('');
    setConsoleVisible(false);

    if (newMode === 'ide') {
      const codeToSet = ideCode || DEFAULT_PLAYGROUND_CODE;
      setEditorValue(codeToSet);
      if (editorRef.current) {
        editorRef.current.setValue(codeToSet);
      }
    } else if (newMode === 'sorting') {
      const codeToSet = ALGO_TEMPLATES[algorithm] || ALGO_TEMPLATES.bubble_sort;
      setEditorValue(codeToSet);
      if (editorRef.current) {
        editorRef.current.setValue(codeToSet);
      }
    }
    
    // Matrix initialization logic on tab focus
    if (newMode === 'matrix') {
      reinitMatrix(matrixRows, matrixCols);
    }
  };

  /* -------------------- MONACO INTEGRATION -------------------- */
  const handleEditorDidMount = (editor, monaco) => {
    editorRef.current = editor;
    monacoRef.current = monaco;
  };

  // Trace line highlighting during playback
  useEffect(() => {
    if (!editorRef.current || !monacoRef.current) return;

    const currentLine = playback.currentStep?.line;
    const newDecorations = [];

    if (currentLine) {
      newDecorations.push({
        range: new monacoRef.current.Range(currentLine, 1, currentLine, 1),
        options: {
          isWholeLine: true,
          className: 'executingLine'
        }
      });
    }

    decorationsRef.current = editorRef.current.deltaDecorations(
      decorationsRef.current,
      newDecorations
    );
  }, [playback.currentIdx, playback.currentStep]);

  // Show compiler/syntax error toasts in editor
  const showEditorError = (message, line, errorType) => {
    if (!editorRef.current || !monacoRef.current) {
      alert(message);
      return;
    }

    const model = editorRef.current.getModel();
    if (!model) return;

    if (line) {
      monacoRef.current.editor.setModelMarkers(model, 'python-errors', [{
        startLineNumber: line,
        startColumn: 1,
        endLineNumber: line,
        endColumn: model.getLineMaxColumn(line),
        message: `${errorType || 'Error'}: ${message}`,
        severity: monacoRef.current.MarkerSeverity.Error
      }]);

      errorDecorationsRef.current = editorRef.current.deltaDecorations(
        errorDecorationsRef.current,
        [{
          range: new monacoRef.current.Range(line, 1, line, 1),
          options: {
            isWholeLine: true,
            className: 'errorLine'
          }
        }]
      );

      editorRef.current.revealLineInCenter(line);
    }

    setErrorToast({ message, line, errorType });
  };

  const clearEditorErrors = () => {
    setErrorToast(null);
    if (!editorRef.current || !monacoRef.current) return;

    const model = editorRef.current.getModel();
    if (model) {
      monacoRef.current.editor.setModelMarkers(model, 'python-errors', []);
    }

    errorDecorationsRef.current = editorRef.current.deltaDecorations(errorDecorationsRef.current, []);
  };

  /* -------------------- AI ANNOTATION HELPERS -------------------- */
  const clearAiAnnotations = useCallback(() => {
    if (!editorRef.current || !monacoRef.current) return;
    const model = editorRef.current.getModel();
    if (model) {
      monacoRef.current.editor.setModelMarkers(model, 'ai-review', []);
    }
    aiDecorationsRef.current = editorRef.current.deltaDecorations(aiDecorationsRef.current, []);
    aiAnnotationsRef.current = {};
  }, []);

  const applyAiAnnotations = useCallback((annotations) => {
    if (!editorRef.current || !monacoRef.current || !annotations?.length) return;
    const editor = editorRef.current;
    const monaco = monacoRef.current;
    const model = editor.getModel();
    if (!model) return;

    // Clear previous AI annotations
    clearAiAnnotations();

    // Build line -> annotation map for hover provider
    const lineMap = {};
    annotations.forEach(a => {
      if (a.line) lineMap[a.line] = a;
    });
    aiAnnotationsRef.current = lineMap;

    // Severity mapping
    const severityMap = {
      error: monaco.MarkerSeverity.Error,
      warning: monaco.MarkerSeverity.Warning,
      info: monaco.MarkerSeverity.Info,
    };

    // 1. Set model markers (squiggle underlines)
    const markers = annotations
      .filter(a => a.line && a.line <= model.getLineCount())
      .map(a => ({
        startLineNumber: a.line,
        startColumn: 1,
        endLineNumber: a.line,
        endColumn: model.getLineMaxColumn(a.line),
        message: `${a.message}${a.suggestion ? '\n💡 ' + a.suggestion : ''}`,
        severity: severityMap[a.severity] || monaco.MarkerSeverity.Info,
        source: 'AI Review',
      }));
    monaco.editor.setModelMarkers(model, 'ai-review', markers);

    // 2. Set gutter decorations + line highlights + inline messages
    const newDecorations = annotations
      .filter(a => a.line && a.line <= model.getLineCount())
      .flatMap(a => {
        const sev = a.severity || 'info';
        const decos = [{
          range: new monaco.Range(a.line, 1, a.line, 1),
          options: {
            isWholeLine: true,
            glyphMarginClassName: `ai-glyph-${sev}`,
            className: `ai-line-${sev}`,
            glyphMarginHoverMessage: { value: `**🤖 AI ${sev.toUpperCase()}:** ${a.message}` },
          },
        }];
        // Add inline after-text decoration
        if (a.message) {
          decos.push({
            range: new monaco.Range(a.line, model.getLineMaxColumn(a.line), a.line, model.getLineMaxColumn(a.line)),
            options: {
              after: {
                content: `  ⚡ ${a.message.length > 60 ? a.message.substring(0, 57) + '...' : a.message}`,
                inlineClassName: `ai-inline-${sev}`,
              },
            },
          });
        }
        return decos;
      });

    aiDecorationsRef.current = editor.deltaDecorations(aiDecorationsRef.current, newDecorations);
  }, [clearAiAnnotations]);

  // Register hover provider once Monaco mounts
  useEffect(() => {
    if (!monacoRef.current) return;
    const monaco = monacoRef.current;

    // Dispose previous provider if exists
    if (hoverProviderRef.current) {
      hoverProviderRef.current.dispose();
    }

    hoverProviderRef.current = monaco.languages.registerHoverProvider('python', {
      provideHover: (model, position) => {
        const annotation = aiAnnotationsRef.current[position.lineNumber];
        if (!annotation) return null;

        const sev = annotation.severity || 'info';
        const sevIcon = sev === 'error' ? '🔴' : sev === 'warning' ? '🟡' : '🔵';

        let hoverContent = `### ${sevIcon} AI Suggestion _(${sev})_\n\n${annotation.message}`;
        if (annotation.suggestion) {
          hoverContent += `\n\n**💡 Suggested fix:**\n\`\`\`python\n${annotation.suggestion}\n\`\`\``;
        }
        if (annotation.type) {
          hoverContent += `\n\n---\n_Category: ${annotation.type}_`;
        }

        return {
          range: new monaco.Range(position.lineNumber, 1, position.lineNumber, model.getLineMaxColumn(position.lineNumber)),
          contents: [{ value: hoverContent, isTrusted: true }],
        };
      },
    });

    return () => {
      if (hoverProviderRef.current) {
        hoverProviderRef.current.dispose();
        hoverProviderRef.current = null;
      }
    };
  }, []);

  /* -------------------- CODE EXECUTION -------------------- */
  const stopIdeExecution = () => {
    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify({ type: 'stop' }));
    }
    setIsRunningIde(false);
    setWaitingInputPrompt(null);
  };

  const handleTerminalInputSubmit = (e) => {
    e.preventDefault();
    if (!wsRef.current || wsRef.current.readyState !== WebSocket.OPEN) return;
    const val = terminalInputValue;
    wsRef.current.send(JSON.stringify({ type: 'stdin', value: val }));
    setTerminalInputValue('');
    setWaitingInputPrompt(null);
  };

  const runIdeViaHttpFallback = async (code) => {
    try {
      const response = await fetch(`${API_BASE_URL}/run`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          code,
          input_array: [],
          algorithm: '',
          stdin: stdinInput,
        }),
      });
      const data = await response.json();
      if (data.error) {
        showEditorError(data.error, data.error_line, data.error_type);
        const errorSummary = `❌ ${data.error_type || 'Error'}${data.error_line ? ` (Line ${data.error_line})` : ''}: ${data.error}`;
        const combinedOutput = data.console_output
          ? `${data.console_output.trimEnd()}\n\n${errorSummary}`
          : errorSummary;
        setConsoleOutput(combinedOutput);
      } else {
        setConsoleOutput(data.console_output ? data.console_output : '(Program finished with no output)');
      }
    } catch {
      showEditorError(`Network error: Could not connect to backend server at ${API_BASE_URL}.`, null, 'ConnectionError');
    } finally {
      setIsRunningIde(false);
      setWaitingInputPrompt(null);
    }
  };

  const runIdeInteractive = (code) => {
    if (wsRef.current) {
      try { wsRef.current.close(); } catch {}
    }
    setActiveRightTab('console');
    setConsoleOutput('');
    setIsRunningIde(true);
    setWaitingInputPrompt(null);
    setTerminalInputValue('');

    let opened = false;
    let finished = false;
    const ws = new WebSocket(`${WS_BASE_URL}/ws/run`);
    wsRef.current = ws;

    ws.onopen = () => {
      opened = true;
      ws.send(JSON.stringify({ code, stdin: stdinInput }));
    };

    ws.onmessage = (event) => {
      const msg = JSON.parse(event.data);
      if (msg.type === 'stdout') {
        setConsoleOutput(prev => prev + msg.data);
      } else if (msg.type === 'input_request') {
        setWaitingInputPrompt(msg.prompt || '');
        setTimeout(() => terminalInputRef.current?.focus(), 30);
      } else if (msg.type === 'error') {
        showEditorError(msg.error, msg.error_line, msg.error_type);
        const errorSummary = `❌ ${msg.error_type || 'Error'}${msg.error_line ? ` (Line ${msg.error_line})` : ''}: ${msg.error}`;
        setConsoleOutput(prev => (prev ? `${prev.trimEnd()}\n\n${errorSummary}` : errorSummary));
        setWaitingInputPrompt(null);
      } else if (msg.type === 'done') {
        finished = true;
        setIsRunningIde(false);
        setWaitingInputPrompt(null);
        setConsoleOutput(prev => (prev === '' ? '(Program finished with no output)' : prev));
        ws.close();
      }
    };

    ws.onerror = () => {
      if (!opened && !finished) {
        finished = true;
        runIdeViaHttpFallback(code);
        return;
      }
      setIsRunningIde(false);
      setWaitingInputPrompt(null);
      showEditorError("WebSocket connection failed. Is the backend server running?", null, "ConnectionError");
    };

    ws.onclose = () => {
      if (!opened && !finished) {
        finished = true;
        runIdeViaHttpFallback(code);
        return;
      }
      setIsRunningIde(false);
      setWaitingInputPrompt(null);
    };
  };

  const runSortingCode = async () => {
    playback.stop();
    clearEditorErrors();

    const isIde = mode === 'ide';
    const code = editorRef.current ? editorRef.current.getValue() : editorValue;

    if (isIde) {
      runIdeInteractive(code);
      return;
    }

    let parsedArray = [];
    if (!arrayInputValue.trim()) {
      showEditorError("Please enter comma-separated numbers for the array input.", null, "ValidationError");
      return;
    }
    parsedArray = arrayInputValue
      .split(',')
      .map(num => Number(num.trim()))
      .filter(val => !isNaN(val));
    if (parsedArray.length === 0) {
      showEditorError("Array input must contain at least one valid number.", null, "ValidationError");
      return;
    }
    setArrayInput(parsedArray);

    try {
      const response = await fetch(`${API_BASE_URL}/run`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          code: code,
          input_array: parsedArray,
          algorithm: isIde ? "" : algorithm,
          stdin: isIde ? stdinInput : ""
        })
      });

      const data = await response.json();

      if (data.error) {
        showEditorError(data.error, data.error_line, data.error_type);
        const errorSummary = `❌ ${data.error_type || 'Error'}${data.error_line ? ` (Line ${data.error_line})` : ''}: ${data.error}`;
        const combinedOutput = data.console_output
          ? `${data.console_output.trimEnd()}\n\n${errorSummary}`
          : errorSummary;
        setConsoleOutput(combinedOutput);
        if (!isIde) setConsoleVisible(true);
        return;
      }

      setConsoleOutput(isIde && !data.console_output ? '(Program finished with no output)' : (data.console_output || ''));
      if (data.console_output && !isIde) setConsoleVisible(true);

      if (isIde) {
        return;
      }

      const rawSteps = data.steps || [];
      if (rawSteps.length === 0) {
        showEditorError("No execution steps returned from run.", null, "TraceError");
        return;
      }

      // Post-process steps: merge consecutive swap pairs into single clean steps.
      const steps = [];
      for (let i = 0; i < rawSteps.length; i++) {
        const curr = rawSteps[i];
        const next = rawSteps[i + 1];

        // Detect a swap pair: two consecutive steps both with a non-null swap index
        if (
          curr.swap !== null && curr.swap !== undefined &&
          next && next.swap !== null && next.swap !== undefined
        ) {
          // Keep the SECOND step (completed state) but mark both indices as swapping
          steps.push({
            ...next,
            swap: [curr.swap, next.swap],    // array of both swapped indices
            compare: next.compare || curr.compare
          });
          i++; // skip the intermediate step
        } else {
          steps.push(curr);
        }
      }

      playback.load(steps);

    } catch (err) {
      console.error("Failed to run code:", err);
      showEditorError("Network error: Could not connect to backend server.", null, "ConnectionError");
    }
  };

  /* -------------------- AI REVIEW RUNNER -------------------- */
  const runAiReview = async () => {
    const code = editorRef.current ? editorRef.current.getValue() : editorValue;
    if (!code.trim()) {
      setActiveRightTab('review');
      setReviewError('No code in the editor to review.');
      return;
    }

    setReviewLoading(true);
    setReviewError(null);
    setReviewReport(null);
    setActiveRightTab('review');
    setReviewSubTab('review');
    clearAiAnnotations();

    try {
      const res = await fetch(`${API_BASE_URL}/review`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code, trace: playback?.steps || [] }),
      });

      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        throw new Error(errData.detail || `Server error ${res.status}`);
      }

      const data = await res.json();
      if (data.error) {
        throw new Error(data.error);
      }

      setReviewReport(data);

      // Apply inline annotations to Monaco editor
      if (data.annotations && data.annotations.length > 0) {
        applyAiAnnotations(data.annotations);
      }
    } catch (e) {
      const msg = e?.message || 'Unknown error occurred.';
      setReviewError(
        msg === 'Failed to fetch'
          ? `Could not connect to backend API at ${API_BASE_URL}. Make sure uvicorn is running on port 8000.`
          : msg
      );
    } finally {
      setReviewLoading(false);
    }
  };

  // Helper: copy to clipboard with feedback
  const handleCopyCode = (code) => {
    navigator.clipboard.writeText(code || '').then(() => {
      setCopyFeedback(true);
      setTimeout(() => setCopyFeedback(false), 2000);
    });
  };

  // Helper: replace editor code with optimized version
  const handleReplaceCode = (newCode) => {
    if (!newCode || !editorRef.current) return;
    editorRef.current.setValue(newCode);
    setEditorValue(newCode);
    setIdeCode(newCode);
    clearAiAnnotations();
    setReviewReport(null);
    setReviewSubTab('review');
    setActiveRightTab('console');
  };

  /* -------------------- STACK METHODS -------------------- */
  const handleStackPush = (e) => {
    e.preventDefault();
    if (isAnimatingStack || stackValue.trim() === '') return;
    const val = Number(stackValue.trim());
    if (isNaN(val)) return;

    const newStack = [...stack, val];
    setStack(newStack);
    setNewStackIndex(newStack.length - 1);
    setStackValue('');
    setIsAnimatingStack(true);

    setTimeout(() => {
      setNewStackIndex(null);
      setIsAnimatingStack(false);
    }, 350);
  };

  const handleStackPop = () => {
    if (isAnimatingStack || stack.length === 0) return;

    setIsAnimatingStack(true);
    setPoppingIndex(stack.length - 1);

    setTimeout(() => {
      setStack(prev => prev.slice(0, -1));
      setPoppingIndex(null);
      setIsAnimatingStack(false);
    }, 300);
  };

  /* -------------------- QUEUE METHODS -------------------- */
  const handleQueueEnqueue = (e) => {
    e.preventDefault();
    if (isAnimatingQueue || queueValue.trim() === '') return;
    const val = Number(queueValue.trim());
    if (isNaN(val)) return;

    const newQueue = [...queue, val];
    setQueue(newQueue);
    setNewQueueIndex(newQueue.length - 1);
    setQueueValue('');
    setIsAnimatingQueue(true);

    setTimeout(() => {
      setNewQueueIndex(null);
      setIsAnimatingQueue(false);
    }, 350);
  };

  const handleQueueDequeue = () => {
    if (isAnimatingQueue || queue.length === 0) return;

    setIsAnimatingQueue(true);
    setDequeueIndex(0);

    setTimeout(() => {
      setQueue(prev => prev.slice(1));
      setDequeueIndex(null);
      setIsAnimatingQueue(false);
    }, 300);
  };

  /* -------------------- LINKED LIST METHODS -------------------- */
  const handleLLInsert = () => {
    if (llValue.trim() === '') return;
    const val = Number(llValue.trim());
    if (isNaN(val)) return;

    setLinkedList([...linkedList, val]);
    setLlValue('');
    setLlStatus(`Inserted ${val} at the end.`);
    playback.stop();
  };

  const handleLLDelete = () => {
    if (llValue.trim() === '') return;
    const val = Number(llValue.trim());
    if (isNaN(val)) return;

    setLinkedList(linkedList.filter(v => v !== val));
    setLlValue('');
    setLlStatus(`Deleted nodes with value ${val}.`);
    playback.stop();
  };

  const handleLLTraverse = () => {
    if (linkedList.length === 0) return;
    setLlStatus('Starting traversal...');

    const steps = [];
    for (let i = 0; i < linkedList.length; i++) {
      steps.push({
        type: 'll_traverse',
        index: i,
        state: 'visiting',
        value: linkedList[i],
        message: `Visiting Node ${i + 1} with Value: ${linkedList[i]}`
      });
    }

    playback.load(steps, () => {
      setLlStatus("Traversal Completed!");
    });
  };

  const handleLLSearch = () => {
    if (llValue.trim() === '') return;
    const target = Number(llValue.trim());
    if (isNaN(target)) {
      setLlStatus('Please enter a valid number.');
      return;
    }
    setLlValue('');
    setLlStatus(`Searching for ${target}...`);

    if (linkedList.length === 0) {
      setLlStatus("Empty List!");
      return;
    }

    const steps = [];
    let found = false;
    for (let i = 0; i < linkedList.length; i++) {
      if (linkedList[i] === target) {
        steps.push({
          type: 'll_search',
          index: i,
          state: 'found',
          value: linkedList[i],
          message: `Found target ${target} at Node ${i + 1}!`
        });
        found = true;
        break;
      } else {
        steps.push({
          type: 'll_search',
          index: i,
          state: 'checking',
          value: linkedList[i],
          message: `Node ${i + 1} (${linkedList[i]}) is not ${target}. Moving next...`
        });
      }
    }

    if (!found) {
      steps.push({
        type: 'll_search',
        index: linkedList.length - 1,
        state: 'not_found',
        value: linkedList[linkedList.length - 1],
        message: `Target ${target} not found in the list.`
      });
    }

    playback.load(steps, () => {
      setLlStatus(found ? `Found ${target}!` : `Target ${target} not found!`);
    });
  };

  // Synchronize LinkedList message from steps
  useEffect(() => {
    if (mode === 'linkedlist' && playback.currentStep) {
      setLlStatus(playback.currentStep.message);
    }
  }, [playback.currentIdx, playback.currentStep, mode]);

  /* -------------------- TREE METHODS -------------------- */
  const insertBST = (node, value) => {
    if (node === null) {
      return { value, left: null, right: null };
    }
    if (value < node.value) {
      node.left = insertBST(node.left, value);
    } else {
      node.right = insertBST(node.right, value);
    }
    return node;
  };

  const findMin = (node) => {
    while (node.left) node = node.left;
    return node;
  };

  const deleteBST = (node, value) => {
    if (node === null) return null;
    if (value < node.value) {
      node.left = deleteBST(node.left, value);
    } else if (value > node.value) {
      node.right = deleteBST(node.right, value);
    } else {
      if (!node.left && !node.right) return null;
      if (!node.left) return node.right;
      if (!node.right) return node.left;
      const successor = findMin(node.right);
      node.value = successor.value;
      node.right = deleteBST(node.right, successor.value);
    }
    return node;
  };

  const handleTreeInsert = () => {
    if (treeValue.trim() === '') return;
    const val = Number(treeValue.trim());
    if (isNaN(val)) return;

    const newTree = insertBST(tree ? JSON.parse(JSON.stringify(tree)) : null, val);
    setTree(newTree);
    setTreeValue('');
    setTreeStatus(`Inserted ${val} in BST.`);
    playback.stop();
  };

  const handleTreeDelete = () => {
    if (treeValue.trim() === '') return;
    const val = Number(treeValue.trim());
    if (isNaN(val)) return;

    const newTree = deleteBST(tree ? JSON.parse(JSON.stringify(tree)) : null, val);
    setTree(newTree);
    setTreeValue('');
    setTreeStatus(`Deleted ${val} from BST.`);
    playback.stop();
  };

  // BST Traversal computations
  const getInorder = (node, result) => {
    if (!node) return;
    getInorder(node.left, result);
    result.push(node.value);
    getInorder(node.right, result);
  };
  const getPreorder = (node, result) => {
    if (!node) return;
    result.push(node.value);
    getPreorder(node.left, result);
    getPreorder(node.right, result);
  };
  const getPostorder = (node, result) => {
    if (!node) return;
    getPostorder(node.left, result);
    getPostorder(node.right, result);
    result.push(node.value);
  };
  const getLevelorder = (root, result) => {
    const q = [];
    if (root) q.push(root);
    while (q.length > 0) {
      const node = q.shift();
      result.push(node.value);
      if (node.left) q.push(node.left);
      if (node.right) q.push(node.right);
    }
  };

  const handleTreeTraversal = (type) => {
    if (!tree) return;
    const result = [];
    if (type === "inorder") getInorder(tree, result);
    else if (type === "preorder") getPreorder(tree, result);
    else if (type === "postorder") getPostorder(tree, result);
    else if (type === "levelorder") getLevelorder(tree, result);

    if (result.length === 0) return;
    setTreeStatus(`Starting ${type} traversal...`);

    const steps = result.map((val, idx) => ({
      type: 'tree_visit',
      value: val,
      traversalType: type,
      outputSoFar: result.slice(0, idx + 1).join(" ")
    }));

    playback.load(steps, () => {
      setTreeStatus(result.join(" "));
    });
  };

  // BST Sync Output
  useEffect(() => {
    if (mode === 'tree' && playback.currentStep) {
      setTreeStatus(playback.currentStep.outputSoFar);
    }
  }, [playback.currentIdx, playback.currentStep, mode]);

  /* -------------------- GRAPH METHODS -------------------- */
  const handleAddGraphNode = () => {
    if (nodeValue.trim() === '') return;
    const node = nodeValue.trim();
    if (graphNodes.includes(node)) {
      setGraphStatus(`Node "${node}" already exists.`);
      return;
    }

    setGraph(prev => ({ ...prev, [node]: [] }));
    setGraphNodes([...graphNodes, node]);
    setNodeValue('');
    setGraphStatus(`Added node ${node}.`);
    playback.stop();
  };

  const handleAddGraphEdge = () => {
    const from = edgeFrom.trim();
    const to = edgeTo.trim();

    if (!from || !to || !graph[from] || !graph[to]) {
      setGraphStatus('Both "From" and "To" nodes must exist in the graph first.');
      return;
    }

    setGraph(prev => {
      const adjacent = prev[from] || [];
      if (adjacent.includes(to)) return prev; // already connected
      return { ...prev, [from]: [...adjacent, to] };
    });

    setEdgeFrom('');
    setEdgeTo('');
    setGraphStatus(`Connected ${from} → ${to}.`);
    playback.stop();
  };

  const getBFS = (start) => {
    const visited = new Set();
    const q = [start];
    const order = [];

    while (q.length) {
      const node = q.shift();
      if (!visited.has(node)) {
        visited.add(node);
        order.push(node);
        (graph[node] || []).forEach(n => q.push(n));
      }
    }
    return order;
  };

  const dfsRecursive = (node, visited, order) => {
    visited.add(node);
    order.push(node);
    (graph[node] || []).forEach(n => {
      if (!visited.has(n)) dfsRecursive(n, visited, order);
    });
  };

  const handleGraphTraversal = (type) => {
    const start = graphNodes[0];
    if (!start) return;

    let order = [];
    if (type === "bfs") {
      order = getBFS(start);
    } else {
      const visited = new Set();
      dfsRecursive(start, visited, order);
    }

    if (order.length === 0) return;
    setGraphStatus(`Starting ${type.toUpperCase()}...`);

    const steps = order.map((val, idx) => ({
      type: 'graph_visit',
      currentNode: val,
      visitedSoFar: order.slice(0, idx),
      traversalType: type,
      outputSoFar: order.slice(0, idx + 1).join(" ")
    }));

    playback.load(steps, () => {
      setGraphStatus(order.join(" "));
    });
  };

  // Sync Graph Status
  useEffect(() => {
    if (mode === 'graph' && playback.currentStep) {
      setGraphStatus(playback.currentStep.outputSoFar);
    }
  }, [playback.currentIdx, playback.currentStep, mode]);

  /* -------------------- MATRIX METHODS -------------------- */
  const reinitMatrix = (rCount, cCount) => {
    playback.stop();
    const rowsVal = Math.max(1, Math.min(8, rCount));
    const colsVal = Math.max(1, Math.min(8, cCount));

    setMatrixRows(rowsVal);
    setMatrixCols(colsVal);

    const newMatrix = [];
    let val = 1;
    for (let r = 0; r < rowsVal; r++) {
      const row = [];
      for (let c = 0; c < colsVal; c++) {
        row.push(val++);
      }
      newMatrix.push(row);
    }
    setMatrix(newMatrix);
    setMatrixStatus(`Matrix initialized (${rowsVal}x${colsVal}).`);
  };

  const randomizeMatrix = () => {
    playback.stop();
    const newMatrix = [];
    for (let r = 0; r < matrixRows; r++) {
      const row = [];
      for (let c = 0; c < matrixCols; c++) {
        row.push(Math.floor(Math.random() * 90) + 10);
      }
      newMatrix.push(row);
    }
    setMatrix(newMatrix);
    setMatrixStatus("Randomized matrix values.");
  };

  const loadUserMatrix = () => {
    playback.stop();
    if (!matrixInputValue.trim()) {
      setMatrixStatus("Please enter comma-separated numbers first.");
      return;
    }

    const parsed = matrixInputValue.split(",")
      .map(v => v.trim())
      .filter(v => v !== "")
      .map(Number)
      .filter(n => !isNaN(n));

    if (parsed.length === 0) {
      setMatrixStatus("No valid numbers found in input.");
      return;
    }

    const count = parsed.length;
    const computedCols = Math.max(1, Math.min(8, Math.ceil(count / matrixRows)));
    setMatrixCols(computedCols);

    const newMatrix = [];
    let idx = 0;
    for (let r = 0; r < matrixRows; r++) {
      const row = [];
      for (let c = 0; c < computedCols; c++) {
        if (idx < parsed.length) {
          row.push(parsed[idx++]);
        } else {
          row.push(0);
        }
      }
      newMatrix.push(row);
    }

    setMatrix(newMatrix);
    setMatrixInputValue('');
    setMatrixStatus(`Loaded custom ${matrixRows}x${computedCols} matrix!`);
  };

  const animateTranspose = () => {
    playback.stop();
    const steps = [];
    const origRows = matrix.length;
    const origCols = matrix[0].length;

    let targetMatrix = [];
    for (let c = 0; c < origCols; c++) {
      const row = [];
      for (let r = 0; r < origRows; r++) {
        row.push(0);
      }
      targetMatrix.push(row);
    }

    steps.push({
      type: 'matrix_frame',
      matrixSnapshot: matrix.map(row => [...row]),
      highlights: {},
      message: `Starting Transpose: converting ${origRows}x${origCols} matrix to a transposed ${origCols}x${origRows} structure.`
    });

    let currentTarget = targetMatrix.map(row => [...row]);

    for (let r = 0; r < origRows; r++) {
      for (let c = 0; c < origCols; c++) {
        const origHighlights = {};
        origHighlights[`${r}_${c}`] = 'checking';

        steps.push({
          type: 'matrix_frame',
          matrixSnapshot: matrix.map(row => [...row]),
          highlights: origHighlights,
          message: `[Transpose] Reading M[${r}][${c}] = ${matrix[r][c]}`
        });

        currentTarget[c][r] = matrix[r][c];

        const targetHighlights = {};
        targetHighlights[`${c}_${r}`] = 'swapped';

        steps.push({
          type: 'matrix_frame',
          matrixSnapshot: currentTarget.map(row => [...row]),
          highlights: targetHighlights,
          message: `[Transpose] Placed M[${r}][${c}] (${matrix[r][c]}) into M'[${c}][${r}]`
        });
      }
    }

    playback.load(steps, () => {
      setMatrix(currentTarget);
      setMatrixRows(origCols);
      setMatrixCols(origRows);
      setMatrixStatus(`Transpose completed! Size is now ${origCols}x${origRows}.`);
    });
  };

  const animateRotate90 = () => {
    playback.stop();
    const steps = [];
    const origRows = matrix.length;
    const origCols = matrix[0].length;

    steps.push({
      type: 'matrix_frame',
      matrixSnapshot: matrix.map(row => [...row]),
      highlights: {},
      message: `Rotate 90°: First, transpose ${origRows}x${origCols} to a ${origCols}x${origRows} structure.`
    });

    let currentTarget = [];
    for (let c = 0; c < origCols; c++) {
      const row = [];
      for (let r = 0; r < origRows; r++) {
        row.push(0);
      }
      currentTarget.push(row);
    }

    for (let r = 0; r < origRows; r++) {
      for (let c = 0; c < origCols; c++) {
        const origHighlights = {};
        origHighlights[`${r}_${c}`] = 'checking';

        steps.push({
          type: 'matrix_frame',
          matrixSnapshot: matrix.map(row => [...row]),
          highlights: origHighlights,
          message: `[Transpose Phase] Reading M[${r}][${c}] = ${matrix[r][c]}`
        });

        currentTarget[c][r] = matrix[r][c];

        const targetHighlights = {};
        targetHighlights[`${c}_${r}`] = 'swapped';

        steps.push({
          type: 'matrix_frame',
          matrixSnapshot: currentTarget.map(row => [...row]),
          highlights: targetHighlights,
          message: `[Transpose Phase] Placed M[${r}][${c}] into M'[${c}][${r}]`
        });
      }
    }

    steps.push({
      type: 'matrix_frame',
      matrixSnapshot: currentTarget.map(row => [...row]),
      highlights: {},
      message: "Transpose completed! Now reverse each row horizontally to complete rotation."
    });

    const tempRows = origCols;
    const tempCols = origRows;

    for (let r = 0; r < tempRows; r++) {
      let left = 0;
      let right = tempCols - 1;
      while (left < right) {
        const checkingHighlights = {};
        checkingHighlights[`${r}_${left}`] = 'checking';
        checkingHighlights[`${r}_${right}`] = 'checking';

        steps.push({
          type: 'matrix_frame',
          matrixSnapshot: currentTarget.map(row => [...row]),
          highlights: checkingHighlights,
          message: `[Reverse Row ${r}] Swapping columns M[${r}][${left}] and M[${r}][${right}]`
        });

        const tmp = currentTarget[r][left];
        currentTarget[r][left] = currentTarget[r][right];
        currentTarget[r][right] = tmp;

        const swappedHighlights = {};
        swappedHighlights[`${r}_${left}`] = 'swapped';
        swappedHighlights[`${r}_${right}`] = 'swapped';

        steps.push({
          type: 'matrix_frame',
          matrixSnapshot: currentTarget.map(row => [...row]),
          highlights: swappedHighlights,
          message: `[Reverse Row ${r}] Swapped columns M[${r}][${left}] and M[${r}][${right}]`
        });

        left++;
        right--;
      }
    }

    playback.load(steps, () => {
      setMatrix(currentTarget);
      setMatrixRows(origCols);
      setMatrixCols(origRows);
      setMatrixStatus(`Rotate 90° Completed! Size: ${origCols}x${origRows}.`);
    });
  };

  const animateMirror = () => {
    playback.stop();
    const steps = [];
    let tempMatrix = matrix.map(row => [...row]);
    const rows = tempMatrix.length;
    const cols = tempMatrix[0].length;

    steps.push({
      type: 'matrix_frame',
      matrixSnapshot: tempMatrix.map(row => [...row]),
      highlights: {},
      message: "Mirror: Reversing elements within each row from outer columns inward."
    });

    for (let r = 0; r < rows; r++) {
      let left = 0;
      let right = cols - 1;
      while (left < right) {
        const checkingHighlights = {};
        checkingHighlights[`${r}_${left}`] = 'checking';
        checkingHighlights[`${r}_${right}`] = 'checking';

        steps.push({
          type: 'matrix_frame',
          matrixSnapshot: tempMatrix.map(row => [...row]),
          highlights: checkingHighlights,
          message: `[Row ${r}] Swapping columns M[${r}][${left}] and M[${r}][${right}]`
        });

        const tmp = tempMatrix[r][left];
        tempMatrix[r][left] = tempMatrix[r][right];
        tempMatrix[r][right] = tmp;

        const swappedHighlights = {};
        swappedHighlights[`${r}_${left}`] = 'swapped';
        swappedHighlights[`${r}_${right}`] = 'swapped';

        steps.push({
          type: 'matrix_frame',
          matrixSnapshot: tempMatrix.map(row => [...row]),
          highlights: swappedHighlights,
          message: `[Row ${r}] Swapped columns M[${r}][${left}] and M[${r}][${right}]`
        });

        left++;
        right--;
      }
    }

    playback.load(steps, () => {
      setMatrix(tempMatrix);
      setMatrixStatus("Mirror completed!");
    });
  };

  const animateInvert = () => {
    playback.stop();
    const steps = [];
    let tempMatrix = matrix.map(row => [...row]);
    const rows = tempMatrix.length;
    const cols = tempMatrix[0].length;

    steps.push({
      type: 'matrix_frame',
      matrixSnapshot: tempMatrix.map(row => [...row]),
      highlights: {},
      message: "Inverting values: Negating each cell value M[r][c] = -M[r][c]."
    });

    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const checkingHighlights = {};
        checkingHighlights[`${r}_${c}`] = 'checking';

        steps.push({
          type: 'matrix_frame',
          matrixSnapshot: tempMatrix.map(row => [...row]),
          highlights: checkingHighlights,
          message: `Inverting cell [${r}, ${c}]: negating ${tempMatrix[r][c]}`
        });

        tempMatrix[r][c] = -tempMatrix[r][c];

        const swappedHighlights = {};
        swappedHighlights[`${r}_${c}`] = 'swapped';

        steps.push({
          type: 'matrix_frame',
          matrixSnapshot: tempMatrix.map(row => [...row]),
          highlights: swappedHighlights,
          message: `Inverted cell [${r}, ${c}] to ${tempMatrix[r][c]}`
        });
      }
    }

    playback.load(steps, () => {
      setMatrix(tempMatrix);
      setMatrixStatus("Value inversion completed!");
    });
  };

  // Sync Matrix Message Status
  useEffect(() => {
    if (mode === 'matrix' && playback.currentStep) {
      setMatrixStatus(playback.currentStep.message);
    }
  }, [playback.currentIdx, playback.currentStep, mode]);

  return (
    <div className="app-container">
      {/* SIDEBAR NAVIGATION */}
      <aside className="sidebar">
        <div className="sidebar-top">
          <div className="logo-icon-container" title="DSA Visualizer Playground">
            <div className="logo-icon">⚡</div>
          </div>
          <nav className="nav-menu">
            <button className={`nav-item ide-tab ${mode === 'ide' ? 'active' : ''}`} onClick={() => handleModeChange('ide')} title="Playground IDE">
              <svg className="nav-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                <polyline points="16 18 22 12 16 6"></polyline>
                <polyline points="8 6 2 12 8 18"></polyline>
              </svg>
              <span className="nav-item-label">IDE</span>
            </button>
            <button className={`nav-item sorting-tab ${mode === 'sorting' ? 'active' : ''}`} onClick={() => handleModeChange('sorting')} title="Sorting Visualizer">
              <svg className="nav-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                <line x1="18" y1="20" x2="18" y2="10"></line>
                <line x1="12" y1="20" x2="12" y2="4"></line>
                <line x1="6" y1="20" x2="6" y2="14"></line>
              </svg>
              <span className="nav-item-label">Sorting</span>
            </button>
            <button className={`nav-item stack-tab ${mode === 'stack' ? 'active' : ''}`} onClick={() => handleModeChange('stack')} title="Stack Visualizer">
              <svg className="nav-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                <polygon points="12 2 2 7 12 12 22 7 12 2"></polygon>
                <polyline points="2 17 12 22 22 17"></polyline>
                <polyline points="2 12 12 17 22 12"></polyline>
              </svg>
              <span className="nav-item-label">Stack</span>
            </button>
            <button className={`nav-item queue-tab ${mode === 'queue' ? 'active' : ''}`} onClick={() => handleModeChange('queue')} title="Queue Visualizer">
              <svg className="nav-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M3 12h18M21 12l-4-4M21 12l-4 4"></path>
                <circle cx="6" cy="12" r="3"></circle>
                <circle cx="14" cy="12" r="3"></circle>
              </svg>
              <span className="nav-item-label">Queue</span>
            </button>
            <button className={`nav-item linkedlist-tab ${mode === 'linkedlist' ? 'active' : ''}`} onClick={() => handleModeChange('linkedlist')} title="Linked List Visualizer">
              <svg className="nav-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                <rect x="3" y="9" width="5" height="6" rx="1"></rect>
                <rect x="16" y="9" width="5" height="6" rx="1"></rect>
                <path d="M8 12h8M13 9l3 3-3 3"></path>
              </svg>
              <span className="nav-item-label">Lists</span>
            </button>
            <button className={`nav-item tree-tab ${mode === 'tree' ? 'active' : ''}`} onClick={() => handleModeChange('tree')} title="Binary Tree Visualizer">
              <svg className="nav-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                <circle cx="12" cy="5" r="3"></circle>
                <circle cx="6" cy="19" r="3"></circle>
                <circle cx="18" cy="19" r="3"></circle>
                <path d="M12 8L7 16M12 8l5 8"></path>
              </svg>
              <span className="nav-item-label">Trees</span>
            </button>
            <button className={`nav-item graph-tab ${mode === 'graph' ? 'active' : ''}`} onClick={() => handleModeChange('graph')} title="Graph Visualizer">
              <svg className="nav-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                <circle cx="18" cy="6" r="3"></circle>
                <circle cx="6" cy="18" r="3"></circle>
                <circle cx="18" cy="18" r="3"></circle>
                <circle cx="6" cy="6" r="3"></circle>
                <path d="M9 6h6M6 9v6M9 18h6M18 9v6M8 8l8 8M16 8l-8 8"></path>
              </svg>
              <span className="nav-item-label">Graphs</span>
            </button>
            <button className={`nav-item matrix-tab ${mode === 'matrix' ? 'active' : ''}`} onClick={() => handleModeChange('matrix')} title="Matrix Visualizer">
              <svg className="nav-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                <rect x="3" y="3" width="18" height="18" rx="2" ry="2"></rect>
                <line x1="9" y1="3" x2="9" y2="21"></line>
                <line x1="15" y1="3" x2="15" y2="21"></line>
                <line x1="3" y1="9" x2="21" y2="9"></line>
                <line x1="3" y1="15" x2="21" y2="15"></line>
              </svg>
              <span className="nav-item-label">Matrix</span>
            </button>
          </nav>
        </div>
        <div className="sidebar-bottom">
          <button className="theme-toggle-btn" onClick={() => setIsDarkMode(!isDarkMode)} title="Toggle Theme">
            {isDarkMode ? (
              <svg className="theme-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <circle cx="12" cy="12" r="5"></circle>
                <line x1="12" y1="1" x2="12" y2="3"></line>
                <line x1="12" y1="21" x2="12" y2="23"></line>
                <line x1="4.22" y1="4.22" x2="5.64" y2="5.64"></line>
                <line x1="18.36" y1="18.36" x2="19.78" y2="19.78"></line>
                <line x1="1" y1="12" x2="3" y2="12"></line>
                <line x1="21" y1="12" x2="23" y2="12"></line>
                <line x1="4.22" y1="19.78" x2="5.64" y2="18.36"></line>
                <line x1="18.36" y1="5.64" x2="19.78" y2="4.22"></line>
              </svg>
            ) : (
              <svg className="theme-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"></path>
              </svg>
            )}
          </button>
        </div>
      </aside>

      {/* MAIN CONTENT WORKSPACE */}
      <main className={`main-content ${mode === 'ide' ? 'ide-layout' : ''}`}>
        {mode === 'ide' ? (
          <div className="playground-workspace">
            {/* Playground Editor Pane */}
            <div className="playground-editor-pane">
              <div className="playground-header">
                <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
                  <span style={{ fontSize: '1.2rem' }}>💻</span>
                  <span style={{ fontWeight: 700, fontSize: '1.05rem', color: 'var(--text-primary)' }}>Python IDE Playground</span>
                  <span
                    title={`Backend API: ${API_BASE_URL}`}
                    style={{
                      fontSize: '0.7rem',
                      fontWeight: 600,
                      padding: '2px 8px',
                      borderRadius: '999px',
                      background: backendStatus === 'online' ? 'rgba(16,185,129,0.12)' : 'rgba(244,63,94,0.12)',
                      color: backendStatus === 'online' ? '#10b981' : '#f43f5e',
                      border: `1px solid ${backendStatus === 'online' ? 'rgba(16,185,129,0.3)' : 'rgba(244,63,94,0.3)'}`,
                    }}
                  >
                    ● {backendStatus === 'online' ? 'API Online' : backendStatus === 'offline' ? 'API Offline' : 'Checking…'}
                  </span>
                </div>
                <div className="playground-actions">
                  <select
                    aria-label="Load IDE Snippet"
                    value={ideSnippet}
                    onChange={(e) => handleIdeSnippetChange(e.target.value)}
                    style={{
                      background: 'var(--bg-input)',
                      color: 'var(--text-primary)',
                      border: '1px solid var(--border-color)',
                      borderRadius: '8px',
                      padding: '7px 10px',
                      fontSize: '0.82rem',
                      cursor: 'pointer',
                    }}
                  >
                    <option value="linear_search">Snippet: Linear Search</option>
                    <option value="binary_search">Snippet: Binary Search</option>
                    <option value="bfs_graph">Snippet: Graph BFS</option>
                    <option value="security_demo">Snippet: Security & Lint Demo</option>
                  </select>
                  <button className="btn-primary" onClick={runSortingCode} disabled={isRunningIde}>
                    <svg className="run-icon" viewBox="0 0 24 24"><polygon points="5 3 19 12 5 21 5 3"></polygon></svg> {isRunningIde ? 'Running…' : 'Run'}
                  </button>
                  {isRunningIde && (
                    <button className="btn-action danger" onClick={stopIdeExecution} style={{ padding: '8px 14px' }}>
                      ⏹ Stop
                    </button>
                  )}
                  <button className="btn-secondary btn-ai-review" onClick={runAiReview} disabled={reviewLoading}>
                    {reviewLoading ? (
                      <>
                        <span className="review-spinner" />
                        Reviewing…
                      </>
                    ) : (
                      <>
                         Analyse with AI
                      </>
                    )}
                  </button>
                </div>
              </div>

              <div className="editor-container playground-editor">
                <div className="editor-header">
                  <div className="window-dots">
                    <span className="dot red"></span>
                    <span className="dot yellow"></span>
                    <span className="dot green"></span>
                  </div>
                  <div className="editor-tabs">
                    <div className="editor-tab active">
                      <span className="tab-icon">🐍</span>
                      <span className="tab-title">main.py</span>
                    </div>
                  </div>
                </div>
                <div className="monaco-instance-wrapper">
                  <Editor
                    height="100%"
                    language="python"
                    theme={isDarkMode ? "vs-dark" : "vs"}
                    value={editorValue}
                    onMount={handleEditorDidMount}
                    options={{
                      automaticLayout: true,
                      fontSize: 13,
                      wordWrap: 'on',
                      lineNumbersMinChars: 3,
                      fontFamily: "'Fira Code', var(--font-mono), monospace",
                      fontLigatures: true,
                      minimap: { enabled: false },
                      glyphMargin: true,
                      cursorBlinking: 'smooth',
                      cursorSmoothCaretAnimation: 'on',
                      smoothScrolling: true,
                      padding: { top: 12, bottom: 12 },
                      roundedSelection: true,
                      scrollbar: {
                        verticalScrollbarSize: 8,
                        horizontalScrollbarSize: 8,
                      }
                    }}
                  />
                </div>
              </div>
              {errorToast && (
                <div className="error-toast" style={{ marginTop: '10px' }}>
                  <div className="error-toast-header">
                    <span className="error-badge">{errorToast.errorType || 'Error'}</span>
                    <button className="error-dismiss" onClick={clearEditorErrors}>✕</button>
                  </div>
                  <pre className="error-message">{errorToast.message}</pre>
                  {errorToast.line && <span className="error-location">Line {errorToast.line}</span>}
                </div>
              )}
            </div>

            {/* Playground Output Panel */}
            <div className="playground-output-pane">
              <div className="output-tabs">
                <button
                  className={`output-tab ${activeRightTab === 'console' ? 'active' : ''}`}
                  onClick={() => setActiveRightTab('console')}
                >
                  Terminal Console
                </button>
                <button
                  className={`output-tab ${activeRightTab === 'review' ? 'active' : ''}`}
                  onClick={() => setActiveRightTab('review')}
                >
                  AI Code Review
                </button>
              </div>

              <div className="output-content">
                {activeRightTab === 'console' && (
                  <div className="console-tab-content" style={{ display: 'flex', flexDirection: 'column', height: '100%', gap: '10px' }}>
                    <div style={{
                      borderBottom: '1px solid var(--border-color)',
                      paddingBottom: '10px',
                    }}>
                      <label
                        htmlFor="ide-stdin"
                        style={{
                          display: 'block',
                          fontSize: '0.75rem',
                          fontWeight: 600,
                          color: 'var(--text-secondary)',
                          marginBottom: '6px',
                        }}
                      >
                        Program Input (stdin — one line per <code>input()</code> call)
                      </label>
                      <textarea
                        id="ide-stdin"
                        rows={3}
                        value={stdinInput}
                        onChange={(e) => setStdinInput(e.target.value)}
                        placeholder="Optional: enter inputs here (e.g. 50↵25↵42)"
                        style={{
                          width: '100%',
                          resize: 'vertical',
                          background: 'var(--bg-input)',
                          color: 'var(--text-primary)',
                          border: '1px solid var(--border-color)',
                          borderRadius: '8px',
                          padding: '8px 10px',
                          fontFamily: 'var(--font-mono)',
                          fontSize: '0.82rem',
                        }}
                      />
                    </div>
                    {consoleOutput && (
                      <div className="console-tab-actions">
                        <button className="console-clear-btn" onClick={() => setConsoleOutput('')}>
                          🗑️ Clear Output
                        </button>
                      </div>
                    )}
                    {consoleOutput ? (
                      <pre className="console-body inline-console" style={{ flex: 1, overflowY: 'auto' }}>{consoleOutput}</pre>
                    ) : (
                      <div className="console-empty">
                        <span style={{ fontSize: '2rem', display: 'block', marginBottom: '8px' }}>⌨</span>
                        Run output will be displayed here. Click the "Run" button to execute.
                      </div>
                    )}
                    {waitingInputPrompt !== null && (
                      <form
                        onSubmit={handleTerminalInputSubmit}
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          gap: '8px',
                          padding: '10px 12px',
                          borderRadius: '8px',
                          background: 'rgba(99, 102, 241, 0.12)',
                          border: '1px solid rgba(99, 102, 241, 0.35)',
                        }}
                      >
                        <span style={{ fontFamily: 'var(--font-mono)', fontSize: '0.82rem', color: 'var(--primary)', fontWeight: 600 }}>
                          ❯ {waitingInputPrompt || 'Enter input:'}
                        </span>
                        <input
                          ref={terminalInputRef}
                          value={terminalInputValue}
                          onChange={(e) => setTerminalInputValue(e.target.value)}
                          placeholder="Type input and press Enter…"
                          style={{ flex: 1, fontFamily: 'var(--font-mono)', fontSize: '0.84rem', padding: '6px 10px' }}
                        />
                        <button type="submit" className="btn-action" style={{ whiteSpace: 'nowrap' }}>
                          Send ↵
                        </button>
                      </form>
                    )}
                  </div>
                )}

                {activeRightTab === 'review' && (
                  <div className="review-tab-content" style={{ display: 'flex', flexDirection: 'column', height: '100%' }}>
                    {reviewLoading && (
                      <div style={{ textAlign: 'center', padding: '60px 20px' }}>
                        <div style={{ fontSize: '2.5rem', marginBottom: '16px' }}>🔍</div>
                        <div style={{ fontWeight: 600, color: 'var(--text-primary)', marginBottom: '8px' }}>
                          Agent is reviewing your code…
                        </div>
                        <div style={{ fontSize: '0.82rem', color: 'var(--text-muted)', lineHeight: 1.6 }}>
                          Running syntax analysis, complexity estimation,<br/>
                          security scan, trace analysis, and Gemini review…
                        </div>
                        <div className="review-progress-bar" style={{ marginTop: '24px' }} />
                      </div>
                    )}

                    {reviewError && !reviewLoading && (
                      <div className="review-error-block">
                        <div style={{ color: '#f43f5e', fontWeight: 600, marginBottom: '6px' }}>⚠ Review Failed</div>
                        <div style={{ fontSize: '0.83rem' }}>{reviewError}</div>
                      </div>
                    )}

                    {!reviewLoading && !reviewError && !reviewReport && (
                      <div className="review-empty">
                        <span style={{ fontSize: '2.5rem', display: 'block', marginBottom: '12px' }}>🤖</span>
                        Click "Analyse with AI" to generate a detailed code quality, complexity, security, and optimization report.
                      </div>
                    )}

                    {!reviewLoading && !reviewError && reviewReport && (
                      <>
                        {reviewReport.ai_fallback_notice && (
                          <div style={{
                            margin: '12px 12px 0',
                            padding: '10px 12px',
                            borderRadius: '8px',
                            background: 'rgba(245, 158, 11, 0.1)',
                            border: '1px solid rgba(245, 158, 11, 0.35)',
                            fontSize: '0.78rem',
                            color: '#f59e0b',
                          }}>
                            <strong>Local Analysis Mode:</strong> {reviewReport.ai_fallback_notice}
                          </div>
                        )}
                        {/* Summary Ribbon */}
                        <div className="review-summary-card" style={{ margin: '12px 12px 0' }}>
                          <div className="section-label">Overall Assessment</div>
                          <p>{reviewReport.code_quality?.summary || 'Review complete.'}</p>
                          <div className="badge-row">
                            <span className={`risk-badge ${reviewReport.security?.risk_level || 'LOW'}`}>
                              Risk: {reviewReport.security?.risk_level || 'LOW'}
                            </span>
                            {reviewReport.complexity?.time && (
                              <span className="complexity-badge-sm">{reviewReport.complexity.time}</span>
                            )}
                            {reviewReport.annotations?.length > 0 && (
                              <span className="annotation-count warnings">
                                {reviewReport.annotations.length} annotation{reviewReport.annotations.length !== 1 ? 's' : ''}
                              </span>
                            )}
                          </div>
                        </div>

                        {/* Sub-Tab Navigation */}
                        <div className="review-sub-tabs">
                          <button className={`review-sub-tab ${reviewSubTab === 'review' ? 'active' : ''}`} onClick={() => setReviewSubTab('review')}>
                            <span className="tab-icon">📝</span> Review
                            {reviewReport.annotations?.length > 0 && (
                              <span className="annotation-count warnings">{reviewReport.annotations.length}</span>
                            )}
                          </button>
                          <button className={`review-sub-tab ${reviewSubTab === 'security' ? 'active' : ''}`} onClick={() => setReviewSubTab('security')}>
                            <span className="tab-icon">🔒</span> Security
                          </button>
                          <button className={`review-sub-tab ${reviewSubTab === 'complexity' ? 'active' : ''}`} onClick={() => setReviewSubTab('complexity')}>
                            <span className="tab-icon">📊</span> Complexity
                          </button>
                          <button className={`review-sub-tab ${reviewSubTab === 'optimized' ? 'active' : ''}`} onClick={() => setReviewSubTab('optimized')}>
                            <span className="tab-icon">🛠️</span> Optimized
                          </button>
                          <button className={`review-sub-tab ${reviewSubTab === 'annotated' ? 'active' : ''}`} onClick={() => setReviewSubTab('annotated')}>
                            <span className="tab-icon">💬</span> Annotated
                          </button>
                        </div>

                        {/* Sub-Tab Content */}
                        <div className="review-sub-tab-content">

                          {/* ── TAB: Review ────────────────────────── */}
                          {reviewSubTab === 'review' && (
                            <div>
                              {/* Annotation Summary */}
                              {reviewReport.annotations?.length > 0 && (
                                <>
                                  <div className="annotation-summary-bar">
                                    <div className="annotation-stat error-stat">
                                      <span className="stat-count">{reviewReport.annotations.filter(a => a.severity === 'error').length}</span>
                                      <span style={{ color: 'var(--text-muted)' }}>Errors</span>
                                    </div>
                                    <div className="annotation-stat warning-stat">
                                      <span className="stat-count">{reviewReport.annotations.filter(a => a.severity === 'warning').length}</span>
                                      <span style={{ color: 'var(--text-muted)' }}>Warnings</span>
                                    </div>
                                    <div className="annotation-stat info-stat">
                                      <span className="stat-count">{reviewReport.annotations.filter(a => a.severity === 'info').length}</span>
                                      <span style={{ color: 'var(--text-muted)' }}>Info</span>
                                    </div>
                                  </div>

                                  {/* Annotation Items */}
                                  {reviewReport.annotations.map((a, idx) => (
                                    <div
                                      key={idx}
                                      className="annotation-item"
                                      onClick={() => {
                                        if (a.line && editorRef.current) {
                                          editorRef.current.revealLineInCenter(a.line);
                                          editorRef.current.setPosition({ lineNumber: a.line, column: 1 });
                                          editorRef.current.focus();
                                        }
                                      }}
                                    >
                                      <div className="annotation-item-header">
                                        <span className={`severity-dot ${a.severity || 'info'}`} />
                                        {a.line && <span className="line-badge">L{a.line}</span>}
                                        <span className="annotation-type-badge">{a.type || 'suggestion'}</span>
                                      </div>
                                      <div className="annotation-message">{a.message}</div>
                                      {a.suggestion && (
                                        <div className="annotation-suggestion">
                                          <strong>💡 Fix: </strong>{a.suggestion}
                                        </div>
                                      )}
                                    </div>
                                  ))}
                                </>
                              )}

                              {(!reviewReport.annotations || reviewReport.annotations.length === 0) && (
                                <div style={{ textAlign: 'center', padding: '30px', color: 'var(--text-muted)' }}>
                                  <span style={{ fontSize: '2rem', display: 'block', marginBottom: '8px' }}>✅</span>
                                  No inline issues found. Your code looks good!
                                </div>
                              )}

                              {/* Code Quality Section */}
                              {reviewReport.code_quality && (
                                <div className="report-section-card" style={{ marginTop: '12px' }}>
                                  <div className="section-card-header">✍️ Code Quality</div>
                                  <div className="section-card-body">
                                    <div style={{ marginBottom: '10px' }}>
                                      <strong style={{ color: 'var(--text-primary)' }}>Readability</strong>
                                      <p style={{ marginTop: '4px' }}>{reviewReport.code_quality?.readability}</p>
                                    </div>
                                    <div style={{ marginBottom: '10px' }}>
                                      <strong style={{ color: 'var(--text-primary)' }}>Naming</strong>
                                      <p style={{ marginTop: '4px' }}>{reviewReport.code_quality?.naming_conventions}</p>
                                    </div>
                                    {reviewReport.code_quality?.issues?.length > 0 && (
                                      <div style={{ marginTop: '8px' }}>
                                        <strong style={{ color: 'var(--text-primary)' }}>Issues:</strong>
                                        <ul className="issues-list">
                                          {reviewReport.code_quality.issues.map((item, idx) => (
                                            <li key={idx}>{typeof item === 'string' ? item : (item.issue || item.message || JSON.stringify(item))}</li>
                                          ))}
                                        </ul>
                                      </div>
                                    )}
                                  </div>
                                </div>
                              )}
                            </div>
                          )}

                          {/* ── TAB: Security ──────────────────────── */}
                          {reviewSubTab === 'security' && (
                            <div>
                              <div className="report-section-card">
                                <div className="section-card-header">🔒 Security Scan</div>
                                <div className="section-card-body">
                                  <div style={{ marginBottom: '12px', display: 'flex', alignItems: 'center', gap: '10px' }}>
                                    <strong>Risk Level:</strong>
                                    <span className={`risk-badge ${reviewReport.security?.risk_level || 'LOW'}`}>
                                      {reviewReport.security?.risk_level || 'LOW'}
                                    </span>
                                  </div>
                                  {reviewReport.security?.findings?.length > 0 ? (
                                    <ul className="issues-list">
                                      {reviewReport.security.findings.map((item, idx) => (
                                        <li key={idx}>
                                          {typeof item === 'string' ? item : (
                                            <span>
                                              {item.line && <span className="line-badge">L{item.line}</span>}
                                              <span className={`risk-badge-text ${item.severity || 'LOW'}`} style={{ marginRight: '6px' }}>{item.severity || 'LOW'}</span>
                                              {item.issue || item.message}
                                            </span>
                                          )}
                                        </li>
                                      ))}
                                    </ul>
                                  ) : (
                                    <p style={{ color: 'var(--success)', fontStyle: 'italic' }}>✓ No security issues detected.</p>
                                  )}
                                </div>
                              </div>
                            </div>
                          )}

                          {/* ── TAB: Complexity ────────────────────── */}
                          {reviewSubTab === 'complexity' && (
                            <div>
                              <div className="report-section-card">
                                <div className="section-card-header">📊 Complexity Analysis</div>
                                <div className="section-card-body">
                                  <div style={{ display: 'flex', gap: '10px', marginBottom: '12px' }}>
                                    <div className="complexity-badge-pill">
                                      <span className="pill-label">Time</span>
                                      <span className="pill-value">{reviewReport.complexity?.time || '—'}</span>
                                    </div>
                                    <div className="complexity-badge-pill">
                                      <span className="pill-label">Space</span>
                                      <span className="pill-value">{reviewReport.complexity?.space || '—'}</span>
                                    </div>
                                  </div>
                                  <p>{reviewReport.complexity?.explanation}</p>
                                </div>
                              </div>

                              {/* Runtime Analysis */}
                              <div className="report-section-card" style={{ marginTop: '10px' }}>
                                <div className="section-card-header">⏱️ Runtime Analysis</div>
                                <div className="section-card-body">
                                  <div style={{ display: 'flex', gap: '10px', marginBottom: '12px' }}>
                                    <div style={{ flex: 1, background: 'rgba(6,182,212,0.08)', borderRadius: '8px', padding: '10px', textAlign: 'center', border: '1px solid rgba(6,182,212,0.15)' }}>
                                      <div style={{ fontSize: '1.4rem', fontWeight: 700, color: '#06b6d4', fontFamily: 'var(--font-mono)' }}>{reviewReport.runtime_analysis?.total_swaps ?? '—'}</div>
                                      <div style={{ fontSize: '0.68rem', color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.4px' }}>Swaps</div>
                                    </div>
                                    <div style={{ flex: 1, background: 'rgba(6,182,212,0.08)', borderRadius: '8px', padding: '10px', textAlign: 'center', border: '1px solid rgba(6,182,212,0.15)' }}>
                                      <div style={{ fontSize: '1.4rem', fontWeight: 700, color: '#06b6d4', fontFamily: 'var(--font-mono)' }}>{reviewReport.runtime_analysis?.total_comparisons ?? '—'}</div>
                                      <div style={{ fontSize: '0.68rem', color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.4px' }}>Comparisons</div>
                                    </div>
                                  </div>
                                  <p>{reviewReport.runtime_analysis?.observation}</p>
                                </div>
                              </div>

                              {/* Optimization */}
                              <div className="report-section-card" style={{ marginTop: '10px' }}>
                                <div className="section-card-header">⚡ Optimization</div>
                                <div className="section-card-body">
                                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '10px', flexWrap: 'wrap' }}>
                                    <span style={{ fontSize: '0.82rem', color: 'var(--text-muted)' }}>Current:</span>
                                    <span className="complexity-badge-sm" style={{ background: 'rgba(245,158,11,0.1)', color: '#f59e0b', border: '1px solid rgba(245,158,11,0.2)' }}>{reviewReport.optimization?.current_algorithm || '—'}</span>
                                    <span style={{ color: 'var(--text-muted)' }}>→</span>
                                    <span className="complexity-badge-sm" style={{ background: 'rgba(16,185,129,0.1)', color: '#10b981', border: '1px solid rgba(16,185,129,0.2)' }}>{reviewReport.optimization?.suggested_algorithm || 'No change'}</span>
                                  </div>
                                  <p>{reviewReport.optimization?.expected_improvement}</p>
                                </div>
                              </div>
                            </div>
                          )}

                          {/* ── TAB: Optimized Code ────────────────── */}
                          {reviewSubTab === 'optimized' && (
                            <div style={{ display: 'flex', flexDirection: 'column', height: '100%' }}>
                              <div className="code-action-bar">
                                <button
                                  className={`btn-code-action ${copyFeedback ? 'success' : ''}`}
                                  onClick={() => handleCopyCode(reviewReport.optimized_code || reviewReport.improved_code)}
                                >
                                  {copyFeedback ? '✓ Copied!' : '📋 Copy Code'}
                                </button>
                                <button
                                  className="btn-code-action primary"
                                  onClick={() => handleReplaceCode(reviewReport.optimized_code || reviewReport.improved_code)}
                                >
                                  ⚡ Replace Current Code
                                </button>
                              </div>
                              <div style={{ flex: 1, minHeight: '280px' }}>
                                <Editor
                                  height="100%"
                                  language="python"
                                  theme={isDarkMode ? "vs-dark" : "vs"}
                                  value={reviewReport.optimized_code || reviewReport.improved_code || '# No optimized code returned.'}
                                  options={{
                                    readOnly: true,
                                    minimap: { enabled: false },
                                    fontSize: 12,
                                    fontFamily: "'Fira Code', var(--font-mono), monospace",
                                    fontLigatures: true,
                                    automaticLayout: true,
                                    scrollBeyondLastLine: false,
                                    lineNumbers: 'on',
                                    folding: false,
                                    cursorBlinking: 'smooth',
                                    cursorSmoothCaretAnimation: 'on',
                                    smoothScrolling: true,
                                    scrollbar: {
                                      verticalScrollbarSize: 6,
                                      horizontalScrollbarSize: 6,
                                    }
                                  }}
                                />
                              </div>
                            </div>
                          )}

                          {/* ── TAB: Annotated Code ────────────────── */}
                          {reviewSubTab === 'annotated' && (
                            <div style={{ display: 'flex', flexDirection: 'column', height: '100%' }}>
                              <div className="code-action-bar">
                                <button
                                  className={`btn-code-action ${copyFeedback ? 'success' : ''}`}
                                  onClick={() => handleCopyCode(reviewReport.annotated_code)}
                                >
                                  {copyFeedback ? '✓ Copied!' : '📋 Copy Annotated Code'}
                                </button>
                              </div>
                              <div style={{ flex: 1, minHeight: '280px' }}>
                                <Editor
                                  height="100%"
                                  language="python"
                                  theme={isDarkMode ? "vs-dark" : "vs"}
                                  value={reviewReport.annotated_code || '# No annotated code available.'}
                                  options={{
                                    readOnly: true,
                                    minimap: { enabled: false },
                                    fontSize: 12,
                                    fontFamily: "'Fira Code', var(--font-mono), monospace",
                                    fontLigatures: true,
                                    automaticLayout: true,
                                    scrollBeyondLastLine: false,
                                    lineNumbers: 'on',
                                    folding: false,
                                    cursorBlinking: 'smooth',
                                    cursorSmoothCaretAnimation: 'on',
                                    smoothScrolling: true,
                                    scrollbar: {
                                      verticalScrollbarSize: 6,
                                      horizontalScrollbarSize: 6,
                                    }
                                  }}
                                />
                              </div>
                            </div>
                          )}

                        </div>
                      </>
                    )}
                  </div>
                )}
              </div>
            </div>
          </div>
        ) : (
          <>
            {/* CONTROL PANEL */}
            <section className="control-panel">
              <div className="panel-card">
                {/* Sorting Tab Controls */}
                {mode === 'sorting' && (
                  <div className="control-group">
                <div className="config-header">
                  <div className="select-wrapper">
                    <label htmlFor="algorithm">Algorithm Template</label>
                    <select id="algorithm" value={algorithm} onChange={(e) => handleTemplateChange(e.target.value)}>
                      <option value="" disabled>Choose Algorithm...</option>
                      <option value="bubble_sort">Bubble Sort</option>
                      <option value="selection_sort">Selection Sort</option>
                      <option value="insertion_sort">Insertion Sort</option>
                      <option value="merge_sort">Merge Sort</option>
                      <option value="quick_sort">Quick Sort</option>
                      <option value="heap_sort">Heap Sort</option>
                    </select>
                  </div>
                </div>

                {ALGO_INFO[algorithm] && (
                  <div className="algo-guide-card">
                    <div className="algo-guide-badges">
                      <span className="algo-guide-badge">Best: {ALGO_INFO[algorithm].best}</span>
                      <span className="algo-guide-badge">Avg: {ALGO_INFO[algorithm].avg}</span>
                      <span className="algo-guide-badge">Worst: {ALGO_INFO[algorithm].worst}</span>
                      <span className="algo-guide-badge">Space: {ALGO_INFO[algorithm].space}</span>
                    </div>
                    <div style={{ lineHeight: 1.45 }}>{ALGO_INFO[algorithm].summary}</div>
                  </div>
                )}

                {/* Monaco Editor Wrapper */}
                <div className="editor-container">
                  <div className="editor-header">
                    <div className="window-dots">
                      <span className="dot red"></span>
                      <span className="dot yellow"></span>
                      <span className="dot green"></span>
                    </div>
                    <div className="editor-tabs">
                      <div className="editor-tab active">
                        <span className="tab-icon">🐍</span>
                        <span className="tab-title">main.py</span>
                      </div>
                    </div>
                  </div>
                  <div className="monaco-instance">
                    <Editor
                      height="300px"
                      language="python"
                      theme={isDarkMode ? "vs-dark" : "vs"}
                      value={editorValue}
                      onMount={handleEditorDidMount}
                      options={{
                        automaticLayout: true,
                        fontSize: 13,
                        wordWrap: 'on',
                        lineNumbersMinChars: 3,
                        folding: false,
                        minimap: { enabled: false },
                        padding: { top: 10, bottom: 10 },
                        scrollBeyondLastLine: false,
                      }}
                    />
                  </div>
                </div>

                <div className="action-footer">
                  <div className="input-field">
                    <label htmlFor="arrayInput">Array Inputs</label>
                    <div style={{ display: 'flex', gap: '6px' }}>
                      <input
                        id="arrayInput"
                        value={arrayInputValue}
                        onChange={(e) => setArrayInputValue(e.target.value)}
                        placeholder="Enter comma-separated values"
                        style={{ flex: 1 }}
                      />
                      <button
                        type="button"
                        className="btn-outline"
                        onClick={handleRandomizeArray}
                        title="Generate random array"
                        style={{ whiteSpace: 'nowrap', padding: '0 12px' }}
                      >
                        🎲 Random
                      </button>
                    </div>
                  </div>

                  <div className="speed-panel-row">
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <label htmlFor="leftPanelSpeed">Animation Speed</label>
                      <span style={{ fontSize: '0.72rem', fontFamily: 'var(--font-mono)', color: 'var(--primary)', fontWeight: 600 }}>
                        {(300 / playback.speed).toFixed(playback.speed === 75 || playback.speed === 600 || playback.speed === 300 || playback.speed === 150 ? 1 : 2).replace(/\.0$/, '')}x ({playback.speed}ms/step)
                      </span>
                    </div>
                    <div className="speed-presets">
                      {SPEED_PRESETS.map((preset) => (
                        <button
                          key={preset.label}
                          type="button"
                          className={`speed-preset-btn ${playback.speed === preset.delay ? 'active' : ''}`}
                          onClick={() => playback.setSpeed(preset.delay)}
                        >
                          {preset.label}
                        </button>
                      ))}
                    </div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '0.7rem', color: 'var(--text-muted)' }}>
                      <span>Slow</span>
                      <input
                        type="range"
                        id="leftPanelSpeed"
                        min="50"
                        max="1000"
                        step="25"
                        value={1050 - playback.speed}
                        onChange={(e) => playback.setSpeed(1050 - Number(e.target.value))}
                        style={{ flex: 1, accentColor: 'var(--primary)', cursor: 'pointer' }}
                      />
                      <span>Fast</span>
                    </div>
                  </div>
                  <div className="actions-row">
                    <button className="btn-primary" onClick={runSortingCode}>
                      <svg className="run-icon" viewBox="0 0 24 24"><polygon points="5 3 19 12 5 21 5 3"></polygon></svg> Run
                    </button>
                    <ReviewPanel
                      editorRef={editorRef}
                      playback={playback}
                      isDarkMode={isDarkMode}
                    />
                  </div>
                </div>

                {errorToast && (
                  <div className="error-toast">
                    <div className="error-toast-header">
                      <span className="error-badge">{errorToast.errorType || 'Error'}</span>
                      <button className="error-dismiss" onClick={clearEditorErrors}>✕</button>
                    </div>
                    <pre className="error-message">{errorToast.message}</pre>
                    {errorToast.line && <span className="error-location">Line {errorToast.line}</span>}
                  </div>
                )}
              </div>
            )}

            {/* Stack Tab Controls */}
            {mode === 'stack' && (
              <div className="control-group">
                <h3>Stack Operations</h3>
                <form className="action-footer compact" onSubmit={handleStackPush}>
                  <input
                    placeholder="Value to push"
                    className="input-sm"
                    value={stackValue}
                    onChange={(e) => setStackValue(e.target.value)}
                    style={{ background: 'var(--bg-app)', border: '1px solid var(--border-color)', color: 'var(--text-primary)', borderRadius: '4px' }}
                  />
                  <button type="submit" className="btn-action">Push</button>
                  <button type="button" className="btn-action danger" onClick={handleStackPop}>Pop</button>
                </form>
              </div>
            )}

            {/* Queue Tab Controls */}
            {mode === 'queue' && (
              <div className="control-group">
                <h3>Queue Operations</h3>
                <form className="action-footer compact" onSubmit={handleQueueEnqueue}>
                  <input
                    placeholder="Value to enqueue"
                    className="input-sm"
                    value={queueValue}
                    onChange={(e) => setQueueValue(e.target.value)}
                    style={{ background: 'var(--bg-app)', border: '1px solid var(--border-color)', color: 'var(--text-primary)', borderRadius: '4px' }}
                  />
                  <button type="submit" className="btn-action">Enqueue</button>
                  <button type="button" className="btn-action danger" onClick={handleQueueDequeue}>Dequeue</button>
                </form>
              </div>
            )}

            {/* Linked List Tab Controls */}
            {mode === 'linkedlist' && (
              <div className="control-group">
                <h3>Linked List Operations</h3>
                <div className="action-footer compact">
                  <input
                    placeholder="Value"
                    className="input-sm"
                    value={llValue}
                    onChange={(e) => setLlValue(e.target.value)}
                    style={{ background: 'var(--bg-app)', border: '1px solid var(--border-color)', color: 'var(--text-primary)', borderRadius: '4px' }}
                  />
                  <button className="btn-action" onClick={handleLLInsert}>Insert End</button>
                  <button className="btn-action danger" onClick={handleLLDelete}>Delete Value</button>
                </div>
                <div className="traversal-group">
                  <div className="button-grid">
                    <button className="btn-outline" onClick={handleLLSearch}>Search Value</button>
                    <button className="btn-outline" onClick={handleLLTraverse}>Traverse</button>
                  </div>
                  <div className="traversal-output">
                    <span className="label">Status:</span> <span className="result">{llStatus}</span>
                  </div>
                </div>
              </div>
            )}

            {/* BST Tab Controls */}
            {mode === 'tree' && (
              <div className="control-group">
                <h3>Binary Search Tree Operations</h3>
                <div className="action-footer compact">
                  <input
                    placeholder="Value"
                    className="input-sm"
                    value={treeValue}
                    onChange={(e) => setTreeValue(e.target.value)}
                    style={{ background: 'var(--bg-app)', border: '1px solid var(--border-color)', color: 'var(--text-primary)', borderRadius: '4px' }}
                  />
                  <button className="btn-action" onClick={handleTreeInsert}>Insert</button>
                  <button className="btn-action danger" onClick={handleTreeDelete}>Delete</button>
                </div>
                <div className="traversal-group">
                  <div className="button-grid">
                    <button className="btn-outline" onClick={() => handleTreeTraversal('inorder')}>Inorder</button>
                    <button className="btn-outline" onClick={() => handleTreeTraversal('preorder')}>Preorder</button>
                    <button className="btn-outline" onClick={() => handleTreeTraversal('postorder')}>Postorder</button>
                    <button className="btn-outline" onClick={() => handleTreeTraversal('levelorder')}>Level Order</button>
                  </div>
                  <div className="traversal-output">
                    <span className="label">Output:</span> <span className="result">{treeStatus}</span>
                  </div>
                </div>
              </div>
            )}

            {/* Graph Tab Controls */}
            {mode === 'graph' && (
              <div className="control-group">
                <h3>Graph Operations</h3>
                <div className="sub-section" style={{ marginBottom: '15px' }}>
                  <div className="action-footer compact">
                    <input
                      placeholder="Node name"
                      className="input-sm"
                      value={nodeValue}
                      onChange={(e) => setNodeValue(e.target.value)}
                      style={{ background: 'var(--bg-app)', border: '1px solid var(--border-color)', color: 'var(--text-primary)', borderRadius: '4px' }}
                    />
                    <button className="btn-action" onClick={handleAddGraphNode}>Add Node</button>
                  </div>
                </div>
                <div className="sub-section" style={{ marginBottom: '15px' }}>
                  <div className="action-footer compact">
                    <input
                      placeholder="From"
                      className="input-sm"
                      value={edgeFrom}
                      onChange={(e) => setEdgeFrom(e.target.value)}
                      style={{ width: '80px', background: 'var(--bg-app)', border: '1px solid var(--border-color)', color: 'var(--text-primary)', borderRadius: '4px' }}
                    />
                    <input
                      placeholder="To"
                      className="input-sm"
                      value={edgeTo}
                      onChange={(e) => setEdgeTo(e.target.value)}
                      style={{ width: '80px', background: 'var(--bg-app)', border: '1px solid var(--border-color)', color: 'var(--text-primary)', borderRadius: '4px' }}
                    />
                    <button className="btn-action" onClick={handleAddGraphEdge}>Connect</button>
                  </div>
                </div>
                <div className="traversal-group">
                  <div className="button-grid">
                    <button className="btn-outline" onClick={() => handleGraphTraversal('bfs')}>BFS</button>
                    <button className="btn-outline" onClick={() => handleGraphTraversal('dfs')}>DFS</button>
                  </div>
                  <div className="traversal-output">
                    <span className="label">Output:</span> <span className="result">{graphStatus}</span>
                  </div>
                </div>
              </div>
            )}

            {/* Matrix Tab Controls */}
            {mode === 'matrix' && (
              <div className="control-group">
                <h3>Matrix Operations</h3>
                <div className="sub-section" style={{ marginBottom: '15px' }}>
                  <div className="action-footer compact" style={{ gap: '8px' }}>
                    <label style={{ fontSize: '0.85rem', color: 'var(--text-secondary)' }}>Rows:</label>
                    <input
                      type="number"
                      className="input-sm"
                      style={{ width: '55px', background: 'var(--bg-app)', border: '1px solid var(--border-color)', color: 'var(--text-primary)', borderRadius: '4px' }}
                      min="1" max="8"
                      value={matrixRows}
                      onChange={(e) => reinitMatrix(Number(e.target.value), matrixCols)}
                    />
                    <label style={{ fontSize: '0.85rem', color: 'var(--text-secondary)', marginLeft: '4px' }}>Cols:</label>
                    <input
                      type="number"
                      className="input-sm"
                      style={{ width: '55px', background: 'var(--bg-app)', border: '1px solid var(--border-color)', color: 'var(--text-primary)', borderRadius: '4px' }}
                      min="1" max="8"
                      value={matrixCols}
                      onChange={(e) => reinitMatrix(matrixRows, Number(e.target.value))}
                    />
                    <button className="btn-action" onClick={randomizeMatrix}>Random</button>
                  </div>
                </div>
                <div className="sub-section" style={{ marginBottom: '15px' }}>
                  <div className="action-footer compact" style={{ gap: '6px' }}>
                    <input
                      placeholder="Values (e.g. 1,2,3,4,5,6,7,8,9)"
                      className="input-sm"
                      style={{ flex: 1, background: 'var(--bg-app)', border: '1px solid var(--border-color)', color: 'var(--text-primary)', borderRadius: '4px' }}
                      value={matrixInputValue}
                      onChange={(e) => setMatrixInputValue(e.target.value)}
                    />
                    <button className="btn-action" onClick={loadUserMatrix} style={{ whiteSpace: 'nowrap' }}>Set Values</button>
                  </div>
                </div>
                <div className="traversal-group">
                  <div className="button-grid" style={{ gridTemplateColumns: '1fr 1fr', gap: '8px' }}>
                    <button className="btn-outline" onClick={animateTranspose}>Transpose</button>
                    <button className="btn-outline" onClick={animateRotate90}>Rotate 90°</button>
                    <button className="btn-outline" onClick={animateMirror}>Mirror (Horiz)</button>
                    <button className="btn-outline" onClick={animateInvert}>Invert Values</button>
                  </div>
                  <div className="traversal-output" style={{ marginTop: '10px' }}>
                    <span className="label">Status:</span> <span className="result">{matrixStatus}</span>
                  </div>
                </div>
              </div>
            )}
          </div>
        </section>

        {/* VISUALIZATION PANEL */}
        <section className="visual-panel">
          <div className="panel-header">
            <h3>Simulation Canvas</h3>
          </div>

          <div className="visualizer-container">
            {/* Visualizers selection render */}
            {mode === 'sorting' && (
              <SortingVisualizer playback={playback} arrayInput={arrayInput} />
            )}
            {mode === 'stack' && (
              <StackVisualizer stack={stack} newIndex={newStackIndex} poppingIndex={poppingIndex} />
            )}
            {mode === 'queue' && (
              <QueueVisualizer queue={queue} newIndex={newQueueIndex} dequeueIndex={dequeueIndex} />
            )}
            {mode === 'linkedlist' && (
              <LinkedListVisualizer linkedList={linkedList} playback={playback} />
            )}
            {mode === 'tree' && (
              <TreeVisualizer tree={tree} playback={playback} />
            )}
            {mode === 'graph' && (
              <GraphVisualizer graph={graph} graphNodes={graphNodes} playback={playback} />
            )}
            {mode === 'matrix' && (
              <MatrixVisualizer matrix={matrix} playback={playback} />
            )}

            {/* Playback Controls deck overlays */}
            {playback.steps.length > 0 && (
              <div className="global-playback">
                <button className="btn-ctrl" title="Step Back" onClick={playback.stepBackward}>⏮</button>
                <button className="btn-ctrl accent" title="Play / Pause" onClick={() => playback.setIsPlaying(!playback.isPlaying)}>
                  {playback.isPlaying ? '⏸' : '▶'}
                </button>
                <button className="btn-ctrl" title="Step Forward" onClick={playback.stepForward}>⏭</button>
                <button className="btn-ctrl" title="Reset Playback" onClick={() => { playback.pause(); playback.setCurrentIdx(0); }}>⏹</button>
                <span className="step-counter">{playback.currentIdx + 1} / {playback.steps.length}</span>
                <div className="progress-track">
                  <div
                    className="progress-fill"
                    style={{ width: `${((playback.currentIdx + 1) / playback.steps.length) * 100}%` }}
                  />
                </div>
                <div className="speed-control">
                  <label htmlFor="globalSpeed">{(300 / playback.speed).toFixed(1).replace(/\.0$/, '')}x</label>
                  <input
                    type="range"
                    id="globalSpeed"
                    title="Slow (left) to Fast (right)"
                    min="50" max="1000" step="25"
                    value={1050 - playback.speed}
                    onChange={(e) => playback.setSpeed(1050 - Number(e.target.value))}
                  />
                </div>
              </div>
            )}
          </div>

          {/* Terminal Console Panel */}
          {consoleOutput && (
            <div className="console-panel">
              <div className="console-header">
                <div className="window-dots">
                  <span className="dot red"></span>
                  <span className="dot yellow"></span>
                  <span className="dot green"></span>
                </div>
                <span className="console-title">⌨ Terminal Console</span>
                <div className="console-actions">
                  <button className="console-btn" onClick={() => setConsoleOutput('')} title="Clear">🗑</button>
                  <button className="console-btn" onClick={() => setConsoleVisible(!consoleVisible)} title="Toggle">
                    {consoleVisible ? '▼' : '▲'}
                  </button>
                </div>
              </div>
              {consoleVisible && (
                <pre className="console-body">{consoleOutput}</pre>
              )}
            </div>
          )}
        </section>
        </>
      )}
      </main>
    </div>
  );
}
