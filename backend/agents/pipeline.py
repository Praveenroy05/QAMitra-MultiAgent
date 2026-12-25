"""The workflow engine (a small LangGraph-style state machine).

A run is an ordered list of steps. A step is either an AI agent or a human approval gate.
`advance()` runs agents one after another until it reaches a gate, then waits for a person.
State is saved in MongoDB after every step, so the UI can show live progress.
"""

import asyncio
import logging
import uuid
from datetime import datetime, timezone

from agents.registry import AGENTS
from lib.db import db
from lib.github import GitHubError
from lib.llm import AIError
from lib.security import decrypt, redact

log = logging.getLogger("pipeline")

# key, title, kind, agent number (0 for gates), what the step does
STEPS = [
    ("discovery", "Repository Discovery", "agent", 1, "Explores repo code, APIs, configs, tests and the live app"),
    ("requirements", "Requirement Analysis", "agent", 2, "Understands requirements and finds gaps"),
    ("planning", "Test Planning", "agent", 3, "Builds the test plan and strategy"),
    ("gate_plan", "Approve Requirements & Test Plan", "gate", 0, "Human review of requirements and test plan"),
    ("scenarios", "Test Scenarios", "agent", 4, "Positive, negative, boundary, e2e and edge scenarios"),
    ("testcases", "Test Cases", "agent", 5, "Detailed steps, data and expected results"),
    ("coverage", "Coverage Analysis", "agent", 6, "Finds missing scenarios and coverage gaps"),
    ("gate_testcases", "Approve Test Cases", "gate", 0, "Human review of scenarios and test cases"),
    ("automation", "Playwright Automation", "agent", 7, "Writes Page Object Model tests in TypeScript"),
    ("gate_automation", "Approve Playwright Scripts", "gate", 0, "Human review of generated code"),
    ("gate_execution", "Approve Test Execution", "gate", 0, "Choose browsers and allow the run"),
    ("execution", "Test Execution", "agent", 8, "Runs tests and collects screenshots, videos, traces"),
    ("failure_analysis", "Failure Analysis", "agent", 9, "Finds the root cause of each failure"),
    ("autofix", "Auto Fix", "agent", 10, "Proposes script fixes and reports app defects"),
    ("gate_fixes", "Approve Fixes", "gate", 0, "Human approval before any change is applied"),
    ("validation", "Validation", "agent", 11, "Re-runs repaired tests to confirm fixes"),
    ("reporting", "Reporting", "agent", 12, "Builds the final QA report"),
]
# Which agents a gate reviews (re-run on "request modifications")
GATE_REVIEWS = {"gate_plan": ["requirements", "planning"], "gate_testcases": ["scenarios", "testcases", "coverage"],
                "gate_automation": ["automation"], "gate_execution": [], "gate_fixes": ["autofix"]}

_tasks: dict[str, asyncio.Task] = {}


def now():
    return datetime.now(timezone.utc)


def new_run(project: dict, member: dict) -> dict:
    return {
        "id": str(uuid.uuid4()), "project_id": project["id"], "owner_id": project["owner_id"],
        "status": "running", "created_at": now(), "created_by": member.get("email") or member["user_id"],
        "browsers": ["chromium"], "outputs": {}, "feedback": {},
        "steps": [{"key": k, "title": t, "kind": kind, "agent": n, "description": desc, "status": "pending",
                   "summary": "", "error": "", "started_at": None, "finished_at": None} for k, t, kind, n, desc in STEPS],
    }


async def audit(project_id: str, run_id: str, actor: str, action: str, detail: str = ""):
    await db.audit_logs.insert_one({"id": str(uuid.uuid4()), "project_id": project_id, "run_id": run_id,
                                    "actor": actor, "action": action, "detail": redact(detail)[:1000], "at": now()})


async def _set_step(run_id: str, key: str, **fields):
    await db.runs.update_one({"id": run_id, "steps.key": key}, {"$set": {f"steps.$.{k}": v for k, v in fields.items()}})


def start(run_id: str):
    """Start (or continue) a run in the background."""
    task = _tasks.get(run_id)
    if task and not task.done():
        return
    _tasks[run_id] = asyncio.create_task(_advance(run_id))


async def _advance(run_id: str):
    while True:
        run = await db.runs.find_one({"id": run_id}, {"_id": 0})
        if not run or run["status"] in ("completed", "failed", "rejected", "stopped"):
            return
        step = next((s for s in run["steps"] if s["status"] != "completed"), None)
        if step is None:
            await db.runs.update_one({"id": run_id}, {"$set": {"status": "completed", "finished_at": now()}})
            await audit(run["project_id"], run_id, "system", "Workflow completed")
            return
        if step["kind"] == "gate":
            await _set_step(run_id, step["key"], status="waiting_for_approval", started_at=now())
            await db.runs.update_one({"id": run_id}, {"$set": {"status": "waiting"}})
            return
        await _set_step(run_id, step["key"], status="in_progress", started_at=now(), error="")
        await db.runs.update_one({"id": run_id}, {"$set": {"status": "running"}})
        project = await db.projects.find_one({"id": run["project_id"]}, {"_id": 0})
        prev = await db.runs.find_one({"project_id": run["project_id"], "id": {"$ne": run_id},
                                       "created_at": {"$lt": run["created_at"]}, "outputs.execution": {"$exists": True}},
                                      {"_id": 0, "outputs.execution": 1}, sort=[("created_at", -1)])
        ctx = {"run": run, "project": project, "outputs": run["outputs"], "feedback": run["feedback"].get(step["key"], ""),
               "token": decrypt(project.get("repo_token_enc", "")) if project.get("repo_token_enc") else "",
               "previous_outputs": (prev or {}).get("outputs")}
        try:
            output, summary = await AGENTS[step["key"]](ctx)
        except (AIError, GitHubError, ValueError, RuntimeError) as exc:
            await _fail(run, step, str(exc))
            return
        except Exception as exc:  # unexpected - log it, show a safe message
            log.exception("agent %s crashed", step["key"])
            await _fail(run, step, f"Unexpected error in {step['title']}: {type(exc).__name__}")
            return
        await db.runs.update_one({"id": run_id}, {"$set": {f"outputs.{step['key']}": output}})
        await _set_step(run_id, step["key"], status="completed", summary=summary, finished_at=now())
        await audit(run["project_id"], run_id, step["title"] + " Agent", "Completed", summary)


async def _fail(run, step, message):
    await _set_step(run["id"], step["key"], status="failed", error=redact(message), finished_at=now())
    await db.runs.update_one({"id": run["id"]}, {"$set": {"status": "failed"}})
    await audit(run["project_id"], run["id"], step["title"] + " Agent", "Failed", message)


async def decide(run: dict, gate_key: str, decision: str, comment: str, actor: str, extra: dict):
    """Apply a human decision on a gate: approve, reject or request_changes."""
    run_id = run["id"]
    await db.approvals.insert_one({"id": str(uuid.uuid4()), "run_id": run_id, "project_id": run["project_id"],
                                   "gate": gate_key, "decision": decision, "comment": redact(comment)[:2000],
                                   "actor": actor, "extra": extra, "at": now()})
    title = next(s["title"] for s in run["steps"] if s["key"] == gate_key)
    await audit(run["project_id"], run_id, actor, f"{decision.replace('_', ' ').title()}: {title}", comment)
    if decision == "reject":
        await _set_step(run_id, gate_key, status="failed", error=f"Rejected by {actor}: {comment}", finished_at=now())
        await db.runs.update_one({"id": run_id}, {"$set": {"status": "rejected"}})
        return
    if decision == "request_changes":
        for key in GATE_REVIEWS[gate_key]:
            await _set_step(run_id, key, status="pending", summary="", error="")
            await db.runs.update_one({"id": run_id}, {"$set": {f"feedback.{key}": comment}})
        await _set_step(run_id, gate_key, status="pending")
        await db.runs.update_one({"id": run_id}, {"$set": {"status": "running"}})
        start(run_id)
        return
    # approve
    if gate_key == "gate_execution":
        await db.runs.update_one({"id": run_id}, {"$set": {"browsers": extra.get("browsers") or ["chromium"]}})
    if gate_key == "gate_automation":
        await db.projects.update_one({"id": run["project_id"]},
                                     {"$set": {"suite_files": run["outputs"]["automation"]["files"]}})
    if gate_key == "gate_fixes":
        await _apply_fixes(run, set(extra.get("fix_ids") or []), actor)
    await _set_step(run_id, gate_key, status="completed", summary=f"Approved by {actor}", finished_at=now())
    await db.runs.update_one({"id": run_id}, {"$set": {"status": "running"}})
    start(run_id)


async def _apply_fixes(run: dict, fix_ids: set, actor: str):
    """Apply approved fixes to automation files only. Application code is never modified."""
    fixes = run["outputs"].get("autofix", {}).get("fixes", [])
    files = {f["path"]: f["content"] for f in run["outputs"]["automation"]["files"]}
    for fx in fixes:
        if fx["id"] in fix_ids and fx["file"] in files:
            files[fx["file"]] = fx["new_content"]
            fx["applied"] = True
            await audit(run["project_id"], run["id"], actor, f"Applied {fx['id']} to {fx['file']}", fx.get("description", ""))
    new_files = [{"path": p, "content": c} for p, c in sorted(files.items())]
    await db.runs.update_one({"id": run["id"]}, {"$set": {"outputs.autofix.fixes": fixes, "outputs.automation.files": new_files}})
    if any(fx.get("applied") for fx in fixes):
        await db.projects.update_one({"id": run["project_id"]}, {"$set": {"suite_files": new_files}})


async def retry(run: dict, actor: str):
    step = next((s for s in run["steps"] if s["status"] == "failed"), None)
    if step is None:
        return
    await _set_step(run["id"], step["key"], status="pending", error="")
    await db.runs.update_one({"id": run["id"]}, {"$set": {"status": "running"}})
    await audit(run["project_id"], run["id"], actor, f"Retried {step['title']}")
    start(run["id"])


async def recover_interrupted():
    """On server start, any step left 'in_progress' was interrupted: mark it failed so it can be retried."""
    async for run in db.runs.find({"status": "running"}, {"_id": 0}):
        busy = [s for s in run["steps"] if s["status"] == "in_progress"]
        for s in busy:
            await _fail(run, s, "Interrupted by a server restart. Click Retry to run this step again.")
        if not busy:
            start(run["id"])
