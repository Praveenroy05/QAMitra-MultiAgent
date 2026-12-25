"""Workflow runs: start, watch, approve / reject / request changes, retry, audit history."""

import os

from fastapi import APIRouter, Depends, HTTPException
from fastapi.responses import FileResponse

from agents import pipeline
from lib.access import get_project, get_run
from lib.db import db
from lib.llm import ai_configured
from lib.roles import can_edit, current_member
from lib.runner import WORKSPACES
from models.schemas import AgentLog, AuditEntry, DecisionIn, Run, RunSummary

router = APIRouter()


@router.post("/projects/{project_id}/runs", response_model=Run)
async def start_run(project_id: str, member: dict = Depends(can_edit)):
    project = await get_project(project_id, member, edit=True)
    if not ai_configured():
        raise HTTPException(status_code=400, detail="OpenAI API key is not configured. Ask the app owner to add the OPENAI_API_KEY secret.")
    if not project.get("app_url") and not project.get("repo_url"):
        raise HTTPException(status_code=400, detail="Connect a repository or an application URL first.")
    if not project.get("requirements_text", "").strip():
        raise HTTPException(status_code=400, detail="Add requirements first (Requirements page).")
    active = await db.runs.find_one({"project_id": project_id, "status": {"$in": ["running", "waiting"]}})
    if active:
        raise HTTPException(status_code=409, detail="A workflow is already active for this project. Finish or stop it first.")
    run = pipeline.new_run(project, member)
    await db.runs.insert_one(dict(run))
    await pipeline.audit(project_id, run["id"], run["created_by"], "Started QA workflow")
    pipeline.start(run["id"])
    return run


@router.get("/projects/{project_id}/runs", response_model=list[RunSummary])
async def list_runs(project_id: str, member: dict = Depends(current_member)):
    await get_project(project_id, member)
    docs = await db.runs.find({"project_id": project_id},
                              {"_id": 0, "id": 1, "status": 1, "created_at": 1, "created_by": 1,
                               "outputs.execution.summary": 1}).sort("created_at", -1).to_list(50)
    out = []
    for d in docs:
        s = (d.get("outputs") or {}).get("execution", {}).get("summary", {})
        out.append({**d, "passed": s.get("passed", 0), "failed": s.get("failed", 0), "total": s.get("total", 0)})
    return out


@router.get("/projects/{project_id}/runs/latest", response_model=Run | None)
async def latest_run(project_id: str, member: dict = Depends(current_member)):
    await get_project(project_id, member)
    return await db.runs.find_one({"project_id": project_id}, {"_id": 0}, sort=[("created_at", -1)])


@router.get("/runs/{run_id}", response_model=Run)
async def read_run(run_id: str, member: dict = Depends(current_member)):
    run, _ = await get_run(run_id, member)
    return run


@router.post("/runs/{run_id}/gates/{gate_key}", response_model=Run)
async def decide_gate(run_id: str, gate_key: str, body: DecisionIn, member: dict = Depends(can_edit)):
    run, _ = await get_run(run_id, member, edit=True)
    step = next((s for s in run["steps"] if s["key"] == gate_key and s["kind"] == "gate"), None)
    if not step:
        raise HTTPException(status_code=404, detail="Approval step not found")
    if step["status"] != "waiting_for_approval":
        raise HTTPException(status_code=409, detail="This step is not waiting for approval")
    if body.decision in ("reject", "request_changes") and not body.comment.strip():
        raise HTTPException(status_code=400, detail="Please add a comment explaining your decision")
    if body.decision == "request_changes" and not pipeline.GATE_REVIEWS[gate_key]:
        raise HTTPException(status_code=400, detail="This step can only be approved or rejected")
    await pipeline.decide(run, gate_key, body.decision, body.comment, member.get("email") or member["user_id"],
                          {"browsers": body.browsers, "fix_ids": body.fix_ids})
    return await db.runs.find_one({"id": run_id}, {"_id": 0})


@router.post("/runs/{run_id}/retry", response_model=Run)
async def retry_run(run_id: str, member: dict = Depends(can_edit)):
    run, _ = await get_run(run_id, member, edit=True)
    if run["status"] != "failed":
        raise HTTPException(status_code=409, detail="Only a failed workflow can be retried")
    await pipeline.retry(run, member.get("email") or member["user_id"])
    return await db.runs.find_one({"id": run_id}, {"_id": 0})


@router.post("/runs/{run_id}/stop", response_model=Run)
async def stop_run(run_id: str, member: dict = Depends(can_edit)):
    run, _ = await get_run(run_id, member, edit=True)
    if run["status"] in ("completed", "stopped"):
        raise HTTPException(status_code=409, detail="Workflow already finished")
    await db.runs.update_one({"id": run_id}, {"$set": {"status": "stopped"}})
    await pipeline.audit(run["project_id"], run_id, member.get("email", ""), "Stopped workflow")
    return await db.runs.find_one({"id": run_id}, {"_id": 0})


@router.get("/runs/{run_id}/evidence")
async def evidence(run_id: str, path: str, member: dict = Depends(current_member)):
    """Download a trace / video / screenshot produced by a test run (only inside this run's folder)."""
    await get_run(run_id, member)
    root = (WORKSPACES / run_id).resolve()
    target = os.path.realpath(path)
    if not target.startswith(str(root)) or not os.path.isfile(target):
        raise HTTPException(status_code=404, detail="Evidence file not found")
    return FileResponse(target, filename=os.path.basename(target))


@router.get("/projects/{project_id}/audit", response_model=list[AuditEntry])
async def audit_history(project_id: str, member: dict = Depends(current_member)):
    await get_project(project_id, member)
    return await db.audit_logs.find({"project_id": project_id}, {"_id": 0}).sort("at", -1).to_list(300)


@router.get("/runs/{run_id}/agent-logs", response_model=list[AgentLog])
async def agent_logs(run_id: str, member: dict = Depends(current_member)):
    await get_run(run_id, member)
    return await db.agent_logs.find({"run_id": run_id}, {"_id": 0}).sort("at", 1).to_list(500)
