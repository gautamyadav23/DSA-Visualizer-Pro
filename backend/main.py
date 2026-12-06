import asyncio
import os
import queue
import sys
import threading

from dotenv import load_dotenv
from fastapi import FastAPI, Request, WebSocket, WebSocketDisconnect
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

sys.path.insert(0, os.path.dirname(__file__))

from executor import execute_user_code, execute_user_code_interactive
from models import CodeRequest, ReviewRequest

load_dotenv()

app = FastAPI(title="DSA Visualiser API", version="2.0.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.exception_handler(Exception)
async def unhandled_exception_handler(request: Request, exc: Exception):
    """Ensure unexpected errors return JSON so CORSMiddleware attaches headers."""
    return JSONResponse(status_code=500, content={"detail": str(exc)})


@app.get("/health")
def health_check():
    """Return backend service health and AI availability status."""
    return {
        "status": "ok",
        "version": "2.0.0",
        "ai_configured": bool(os.getenv("GEMINI_API_KEY", "").strip()),
    }


@app.post("/run")
def run_code(request: CodeRequest):
    """Execute user Python code inside the AST-validated tracing sandbox."""
    return execute_user_code(
        request.code,
        request.input_array,
        request.algorithm,
        request.stdin,
    )


@app.websocket("/ws/run")
async def run_code_ws(websocket: WebSocket):
    """Interactive Python execution WebSocket supporting live stdout and input()."""
    await websocket.accept()
    loop = asyncio.get_running_loop()
    out_queue: asyncio.Queue = asyncio.Queue()
    stdin_queue: queue.Queue = queue.Queue()
    cancel_event = threading.Event()

    def emit_event(event: dict) -> None:
        loop.call_soon_threadsafe(out_queue.put_nowait, event)

    try:
        init_msg = await websocket.receive_json()
        code = init_msg.get("code", "")
        stdin = init_msg.get("stdin", "")

        worker = threading.Thread(
            target=execute_user_code_interactive,
            args=(code, stdin, stdin_queue, emit_event, cancel_event),
            daemon=True,
        )
        worker.start()

        async def receiver():
            try:
                while True:
                    msg = await websocket.receive_json()
                    msg_type = msg.get("type")
                    if msg_type == "stdin":
                        stdin_queue.put(msg.get("value", ""))
                    elif msg_type == "stop":
                        cancel_event.set()
                        stdin_queue.put(None)
                        break
            except WebSocketDisconnect:
                cancel_event.set()
                stdin_queue.put(None)

        recv_task = asyncio.create_task(receiver())
        try:
            while True:
                event = await out_queue.get()
                await websocket.send_json(event)
                if event.get("type") == "done":
                    break
        finally:
            cancel_event.set()
            stdin_queue.put(None)
            recv_task.cancel()
    except WebSocketDisconnect:
        cancel_event.set()
        stdin_queue.put(None)


@app.post("/review")
async def review_code(request: ReviewRequest):
    """
    Agentic AI Code Review endpoint.
    Runs 6 analysis tools in parallel then synthesizes with Gemini 2.5 Flash
    (with deterministic static-analysis fallback if Gemini is unavailable).
    """
    from agent.review_agent import run_review

    report = await run_review(request.code, request.trace)
    return report
