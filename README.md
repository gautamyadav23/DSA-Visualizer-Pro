# DSA Visualizer Pro

An interactive, web-based Data Structures & Algorithms visualizer, integrated Python IDE playground, and Agentic AI code review platform powered by FastAPI, React + Monaco Editor, and Google Gemini 2.5 Flash.

---

## What it does

DSA Visualizer Pro brings coding, runtime execution tracing, algorithm animation, and intelligent code review into a single unified environment:

- **Python IDE Playground** (Monaco Editor) with starter DSA snippets, AST-validated sandboxed execution, live stdout/stderr capture, and active-line trace highlighting
- **7 Interactive DSA Visualizers** for Sorting algorithms, Stack, Queue, Linked List, Binary Search Tree (BST), Graph, and Matrix transformations
- **Agentic AI Code Review Pipeline** that runs six specialized static and runtime analysis tools before synthesizing a structured review with Gemini 2.5 Flash (with deterministic local static-analysis fallback when offline or unconfigured)

---

## Key features

### Python Playground IDE
- Monaco Editor with syntax highlighting, autocomplete, bracket matching, hover tooltips, and dark/light theme support
- Starter snippets (Linear Search, Binary Search, Graph BFS, Security & Lint Demo)
- Safe AST-validated sandboxed execution (`backend/executor.py`) with whitelisted DSA stdlib modules (`math`, `collections`, `heapq`, `bisect`, `itertools`, `functools`, `random`, `string`, `typing`), blocked unsafe calls/dunders, and step/time limits (`MAX_TRACE_STEPS = 5000`, `MAX_EXECUTION_SECONDS = 3.0`)
- Live backend health indicator (`/health`) and terminal console output

### Agentic AI Code Review
The review pipeline (`backend/agent/review_agent.py`) runs six tools concurrently before synthesizing via Gemini 2.5 Flash:

| Tool | What it checks |
|---|---|
| Ruff | Syntax errors, unused code, and PEP 8 lint violations |
| Bandit | Security vulnerabilities (LOW / MEDIUM / HIGH) |
| AST Complexity | Static Big-O time and space complexity (loops & recursion) |
| Runtime Tracer | Execution step, swap, and comparison counts via `ObservableArray` |
| Optimizer | Recognizes DSA patterns (Sorting, Searching, BFS/DFS, DP) and suggests faster algorithms |
| Refactor | Readability, docstrings, and naming improvements |

Results surface inside the editor as:
- Gutter severity markers (`error` / `warning` / `info`) with squiggle underlines
- Hover tooltip cards with line-specific feedback and suggested fixes
- Five review tabs: **Review · Security · Complexity · Optimized · Annotated**
- One-click **Replace Current Code** action from the Optimized tab
- **Local Analysis Mode** graceful fallback when `GEMINI_API_KEY` is missing or the AI service is unreachable

### 7 Interactive DSA Visualizers
- **Sorting**: Bubble, Selection, Insertion, Merge, Quick, and Heap Sort — driven by live `sys.settrace` + `ObservableArray` steps, with random array generator, playback controls (step back, play/pause, step forward, reset, speed slider), variable watch pills, and live comparison/swap counters
- **Stack**: Push and Pop animations with top indicator
- **Queue**: Enqueue and Dequeue animations with front/rear tracking
- **Linked List**: Insert End, Delete Value, Search Value, and Traversal animations
- **Binary Search Tree (BST)**: Insert, Delete, Inorder, Preorder, Postorder, and Level Order traversals
- **Graph**: Add nodes, connect edges, and animate BFS / DFS traversals
- **Matrix**: Configurable dimensions (up to 8x8), random/custom values, Transpose, Rotate 90°, Mirror, and Invert animations

---

## System architecture

```mermaid
graph TD
    User --> Frontend["React frontend (Vite + Monaco)"]
    Frontend --> Backend["FastAPI backend (/health · /run · /review)"]
    Backend --> Executor["AST-validated sandboxed executor + sys.settrace"]
    Backend --> Pipeline["Agentic review pipeline"]
    Pipeline --> Ruff
    Pipeline --> Bandit
    Pipeline --> AST["AST Complexity & Metrics"]
    Pipeline --> Tracer["Runtime Trace Analyzer"]
    Pipeline --> Optimizer["Pattern Optimizer"]
    Pipeline --> Refactor["Gemini Refactor"]
    Ruff & Bandit & AST & Tracer & Optimizer & Refactor --> Gemini["Gemini 2.5 Flash (or Local Fallback)"]
    Gemini --> StructuredReview["Structured JSON review"]
```

---

## Technology stack

| Layer | Technologies |
|---|---|
| Frontend | React 18, Vite 5, Monaco Editor, Custom CSS variables |
| Backend | FastAPI, Uvicorn, Pydantic, `google-genai` SDK |
| AI | Gemini 2.5 Flash (with `gemini-2.5-flash-lite` fallback + offline static fallback) |
| Static analysis | Ruff, Bandit, Python `ast` module |
| Runtime tracing | Custom `sys.settrace` + `ObservableArray` instrumentation |
| Testing | Pytest + FastAPI TestClient (`httpx`) |

---

## Project structure

```text
MajorProject/
├── backend/
│   ├── agent/
│   │   ├── llm_client.py        # Gemini client with retries & model fallback
│   │   ├── prompts.py           # System instructions and JSON schema prompt
│   │   ├── review_agent.py      # Async tool orchestrator & deterministic fallback
│   │   └── tools.py             # 6 analysis tools (Ruff, Bandit, AST, Trace, Opt, Refactor)
│   ├── analysis/
│   │   ├── complexity.py        # AST time & space complexity estimator
│   │   └── metrics.py           # Code quality & naming metrics
│   ├── security/
│   │   └── security_scanner.py  # Ruff & Bandit subprocess runners
│   ├── tests/
│   │   └── test_api_and_sandbox.py
│   ├── .env.example             # Environment variable template
│   ├── executor.py              # AST-validated sandboxed Python runner
│   ├── main.py                  # API routes (/health, /run, /review)
│   ├── models.py                # Pydantic request schemas
│   ├── observable_array.py      # Tracked array for sorting animations
│   └── requirements.txt
└── frontend/
    ├── src/
    │   ├── ai-review/           # ReviewPanel and Monaco gutter styles
    │   ├── components/visualizers/
    │   │   ├── GraphVisualizer.jsx
    │   │   ├── LinkedListVisualizer.jsx
    │   │   ├── MatrixVisualizer.jsx
    │   │   ├── QueueVisualizer.jsx
    │   │   ├── SortingVisualizer.jsx
    │   │   ├── StackVisualizer.jsx
    │   │   └── TreeVisualizer.jsx
    │   ├── hooks/usePlayback.js
    │   ├── App.jsx              # Main workspace layout & IDE
    │   ├── index.css            # Design tokens & light/dark themes
    │   └── main.jsx
    ├── package.json
    └── vite.config.js
```

---

## Setup

### Prerequisites
- Python 3.10+
- Node.js 18+
- A [Gemini API key](https://aistudio.google.com/app/apikey) (optional — local static/trace analysis still works without it)

### 1. Backend

```bash
cd backend

# Create/activate virtual environment
python -m venv venv
venv\Scripts\activate      # Windows
# source venv/bin/activate # macOS / Linux

# Install dependencies
pip install -r requirements.txt
```

Create `backend/.env` from `backend/.env.example`:

```env
GEMINI_API_KEY=your_gemini_api_key_here
```

Start the API server:

```bash
python -m uvicorn main:app --host 127.0.0.1 --port 8000 --reload
```

### 2. Frontend

```bash
cd frontend
npm install
npm run dev
```

Open `http://localhost:5173` in your browser.

---

## Running tests & verification

### Backend test suite

```bash
cd backend
venv\Scripts\python.exe -m pytest -v
```

### Frontend production build

```bash
cd frontend
npm run build
```

---

## Contributors

Department of Information Technology, Acropolis Institute of Technology & Research, Indore (2025–2026) — **DSA Visualizer Pro with Agentic AI Code Review System**.

---

## Deploying Online (Render + Vercel)

1. **Backend on Render**:
   - Create a new **Blueprint** or **Web Service** on [Render](https://render.com) connected to `gautamyadav23/DSA-Visualizer-Pro` (uses [render.yaml](file:///c:/MajorProject/render.yaml) or [backend/Dockerfile](file:///c:/MajorProject/backend/Dockerfile)).
   - Optionally add `GEMINI_API_KEY` in Environment Variables.
   - Copy the deployed backend URL (e.g. `https://dsa-visualizer-pro-api.onrender.com`).

2. **Frontend on Vercel**:
   - Import `gautamyadav23/DSA-Visualizer-Pro` on [Vercel](https://vercel.com) with **Root Directory** set to `frontend` (uses [frontend/vercel.json](file:///c:/MajorProject/frontend/vercel.json)).
   - Add environment variable: `VITE_API_URL=https://<your-render-service>.onrender.com`.
   - Deploy. Both REST (`/run`, `/review`, `/health`) and WebSocket (`wss://.../ws/run`) automatically route to your Render backend.
