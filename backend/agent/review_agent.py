"""
review_agent.py — Orchestrator: runs all tools then calls Gemini for final report
(with a deterministic static-analysis fallback if Gemini is unavailable).
"""
import asyncio
from concurrent.futures import ThreadPoolExecutor
from typing import Any

from agent.tools import (
    syntax_analysis,
    complexity_analysis,
    security_scan,
    trace_analysis,
    optimization_suggestion,
    code_refactor,
)
from analysis.metrics import analyze_metrics
from agent.llm_client import generate_report


# Thread pool for running sync tools in async context
_executor = ThreadPoolExecutor(max_workers=6)


def _safe_run(fn, *args) -> Any:
    """Run a tool function, catching all exceptions so one failure doesn't block others."""
    try:
        return fn(*args)
    except Exception as e:
        return {"error": str(e), "tool_failed": True}


async def _run_in_thread(fn, *args) -> Any:
    """Wrap a synchronous tool in an executor for asyncio.gather compatibility."""
    loop = asyncio.get_running_loop()
    return await loop.run_in_executor(_executor, _safe_run, fn, *args)


def build_fallback_report(code: str, tool_outputs: dict, reason: str) -> dict:
    """Build a complete structured review report from deterministic local tools when Gemini is unavailable."""
    syntax = tool_outputs.get("syntax_analysis") or {}
    complexity = tool_outputs.get("complexity_analysis") or {}
    security = tool_outputs.get("security_scan") or {}
    trace = tool_outputs.get("trace_analysis") or {}
    opt = tool_outputs.get("optimization_suggestion") or {}
    metrics = tool_outputs.get("metrics") or {}

    annotations = []
    for finding in syntax.get("findings", []):
        if finding.get("rule") in {"TOOL_MISSING", "TIMEOUT", "ERROR"}:
            continue
        annotations.append({
            "line": finding.get("line") or 1,
            "severity": "warning",
            "type": "style",
            "message": f"[{finding.get('rule', 'LINT')}] {finding.get('message', '')}",
            "suggestion": "Address this Ruff lint finding for cleaner Python style.",
        })

    for issue in security.get("issues", []):
        if issue.get("test_id") in {"TOOL_MISSING", "TIMEOUT", "ERROR"}:
            continue
        sev = (issue.get("severity") or "LOW").upper()
        annotations.append({
            "line": issue.get("line") or 1,
            "severity": "error" if sev == "HIGH" else "warning",
            "type": "security",
            "message": f"[{issue.get('test_id', 'SEC')}] {issue.get('issue', '')}",
            "suggestion": "Avoid unsafe constructs or hardcoded secrets flagged by Bandit.",
        })

    naming_issues = metrics.get("naming_issues", [])
    quality_issues = [f.get("message") for f in syntax.get("findings", []) if f.get("message")] + naming_issues

    lines = code.splitlines()
    ann_by_line: dict[int, list[str]] = {}
    for ann in annotations:
        ln = ann.get("line")
        if isinstance(ln, int) and 1 <= ln <= len(lines):
            ann_by_line.setdefault(ln, []).append(ann["message"])

    annotated_lines = []
    for idx, line_text in enumerate(lines, start=1):
        for msg in ann_by_line.get(idx, []):
            annotated_lines.append(f"# AI: {msg}")
        annotated_lines.append(line_text)

    risk_level = security.get("risk_level", "LOW")
    sec_findings = [
        {
            "issue": item.get("issue", ""),
            "severity": item.get("severity", "LOW"),
            "line": item.get("line"),
        }
        for item in security.get("issues", [])
        if item.get("test_id") not in {"TOOL_MISSING", "TIMEOUT", "ERROR"}
    ]

    return {
        "ai_fallback_notice": f"Static & trace analysis mode active ({reason}).",
        "annotations": annotations,
        "code_quality": {
            "summary": (
                f"Static analysis completed on {metrics.get('code_lines', 0)} code line(s): "
                f"estimated {complexity.get('time_complexity', 'Unknown')} time, "
                f"{risk_level} security risk, and {len(annotations)} inline finding(s)."
            ),
            "readability": (
                f"Max nesting depth is {metrics.get('max_nesting_depth', 0)}; "
                f"docstrings {'present' if metrics.get('has_docstrings') else 'not detected'}."
            ),
            "naming_conventions": (
                "Follows snake_case naming conventions."
                if not naming_issues
                else "; ".join(naming_issues)
            ),
            "issues": quality_issues,
        },
        "complexity": {
            "time": complexity.get("time_complexity", "Unknown"),
            "space": complexity.get("space_complexity", "Unknown"),
            "explanation": complexity.get("explanation", "Static AST complexity estimation."),
        },
        "security": {
            "risk_level": risk_level,
            "findings": sec_findings,
        },
        "runtime_analysis": {
            "total_swaps": trace.get("total_swaps", 0),
            "total_comparisons": trace.get("total_comparisons", 0),
            "observation": trace.get("pattern_note", "No runtime trace provided."),
        },
        "optimization": {
            "current_algorithm": opt.get("current_algo", "Unknown"),
            "suggested_algorithm": opt.get("suggested_algo", "No suggestion"),
            "expected_improvement": opt.get("improvement", ""),
        },
        "optimized_code": code,
        "annotated_code": "\n".join(annotated_lines) if annotated_lines else code,
    }


async def run_review(code: str, trace: list) -> dict:
    """
    Main agent entry point.
    1. Validates non-empty code.
    2. Runs deterministic tools in parallel (asyncio.gather).
    3. Runs rule-based optimization + Gemini refactor.
    4. Synthesizes via Gemini or returns deterministic fallback if AI is unavailable.
    """
    if not code or not code.strip():
        return {"error": "Code cannot be empty. Please write Python code before requesting a review."}

    # ── Phase 1: run tools 1-4 and metrics in parallel ──────────────────────
    (
        syntax_result,
        complexity_result,
        security_result,
        trace_result,
        metrics_result,
    ) = await asyncio.gather(
        _run_in_thread(syntax_analysis, code),
        _run_in_thread(complexity_analysis, code),
        _run_in_thread(security_scan, code),
        _run_in_thread(trace_analysis, trace),
        _run_in_thread(analyze_metrics, code),
    )

    # ── Phase 2: optimization (needs complexity result) ──────────────────────
    opt_result = await _run_in_thread(optimization_suggestion, code, complexity_result)

    # ── Phase 3: refactor (separate Gemini call — runs after Phase 1) ────────
    refactor_result = await _run_in_thread(code_refactor, code)

    # ── Assemble context for main Gemini call ────────────────────────────────
    tool_outputs = {
        "syntax_analysis": syntax_result,
        "complexity_analysis": complexity_result,
        "security_scan": security_result,
        "trace_analysis": trace_result,
        "optimization_suggestion": opt_result,
        "code_refactor": refactor_result,
        "metrics": metrics_result,
    }

    # ── Phase 4: generate the full report via Gemini (or graceful fallback) ──
    report = await _run_in_thread(generate_report, code, tool_outputs)
    if not isinstance(report, dict) or report.get("error"):
        reason = report.get("error", "AI service unavailable") if isinstance(report, dict) else "Invalid AI response"
        report = build_fallback_report(code, tool_outputs, reason)

    # Attach raw tool outputs for transparency / debugging
    report["_tool_outputs"] = tool_outputs

    return report
