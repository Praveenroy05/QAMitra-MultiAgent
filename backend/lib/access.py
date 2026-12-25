"""Project access checks shared by the routers (who may see / change a project or run)."""

from fastapi import HTTPException

from lib.db import db
from lib.roles import project_scope


async def get_project(project_id: str, member: dict, edit: bool = False) -> dict:
    """Return the project if the member may see it (404 otherwise). edit=True also needs a write role."""
    doc = await db.projects.find_one({"id": project_id, **project_scope(member)}, {"_id": 0})
    if not doc:
        raise HTTPException(status_code=404, detail="Project not found")
    if edit and member["role"] == "viewer":
        raise HTTPException(status_code=403, detail="Viewers cannot change projects")
    return doc


async def get_run(run_id: str, member: dict, edit: bool = False) -> tuple[dict, dict]:
    run = await db.runs.find_one({"id": run_id}, {"_id": 0})
    if not run:
        raise HTTPException(status_code=404, detail="Run not found")
    project = await get_project(run["project_id"], member, edit)
    return run, project


def public_project(doc: dict) -> dict:
    """Strip secrets before sending a project to the browser."""
    out = {k: v for k, v in doc.items() if k not in ("repo_token_enc", "suite_files")}
    out["has_token"] = bool(doc.get("repo_token_enc"))
    out["suite_file_count"] = len(doc.get("suite_files") or [])
    return out
