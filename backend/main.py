from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from dotenv import load_dotenv
import os
import sys

sys.path.insert(0, os.path.dirname(__file__))

from executor import execute_user_code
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
    )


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
