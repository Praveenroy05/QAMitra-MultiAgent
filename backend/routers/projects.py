"""Projects, sample projects and GitHub repository exploration."""

import uuid
from datetime import datetime, timezone

from fastapi import APIRouter, Depends, HTTPException

from lib import github
from lib.access import get_project, public_project
from lib.db import db
from lib.roles import can_edit, current_member, project_scope
from lib.samples import SAMPLES
from lib.security import decrypt, encrypt
from models.schemas import Project, ProjectIn, ProjectPatch, RepoCheckIn, Sample

router = APIRouter()


def _gh_error(exc: github.GitHubError):
    raise HTTPException(status_code=400, detail=str(exc))


@router.get("/samples", response_model=list[Sample])
async def list_samples(member: dict = Depends(current_member)):
    return SAMPLES


@router.get("/projects", response_model=list[Project])
async def list_projects(member: dict = Depends(current_member)):
    docs = await db.projects.find(project_scope(member), {"_id": 0}).sort("created_at", -1).to_list(200)
    return [public_project(d) for d in docs]


async def _create(body: ProjectIn, member: dict) -> dict:
    doc = body.model_dump(exclude={"github_token"})
    doc.update({"id": str(uuid.uuid4()), "owner_id": member["user_id"], "owner_email": member.get("email", ""),
                "created_at": datetime.now(timezone.utc), "suite_files": [],
                "member_emails": [e.strip().lower() for e in body.member_emails if "@" in e]})
    if body.github_token:
        doc["repo_token_enc"] = encrypt(body.github_token.strip())
    await db.projects.insert_one(doc)
    doc.pop("_id", None)
    return public_project(doc)


@router.post("/projects", response_model=Project)
async def create_project(body: ProjectIn, member: dict = Depends(can_edit)):
    if body.repo_url:
        try:
            github.parse_repo_url(body.repo_url)
        except github.GitHubError as exc:
            _gh_error(exc)
    return await _create(body, member)


@router.post("/samples/{key}", response_model=Project)
async def create_from_sample(key: str, member: dict = Depends(can_edit)):
    sample = next((s for s in SAMPLES if s["key"] == key), None)
    if not sample:
        raise HTTPException(status_code=404, detail="Sample not found")
    body = ProjectIn(**{k: sample[k] for k in ("name", "repo_url", "branch", "app_url", "requirements_text")})
    return await _create(body, member)


@router.get("/projects/{project_id}", response_model=Project)
async def read_project(project_id: str, member: dict = Depends(current_member)):
    return public_project(await get_project(project_id, member))


@router.put("/projects/{project_id}", response_model=Project)
async def update_project(project_id: str, body: ProjectPatch, member: dict = Depends(can_edit)):
    await get_project(project_id, member, edit=True)
    changes = body.model_dump(exclude_none=True, exclude={"github_token", "clear_token"})
    if "member_emails" in changes:
        changes["member_emails"] = [e.strip().lower() for e in changes["member_emails"] if "@" in e]
    if body.repo_url:
        try:
            github.parse_repo_url(body.repo_url)
        except github.GitHubError as exc:
            _gh_error(exc)
    update: dict = {"$set": changes} if changes else {}
    if body.github_token:
        update.setdefault("$set", {})["repo_token_enc"] = encrypt(body.github_token.strip())
    elif body.clear_token:
        update["$unset"] = {"repo_token_enc": ""}
    if update:
        await db.projects.update_one({"id": project_id}, update)
    return public_project(await get_project(project_id, member))


@router.delete("/projects/{project_id}")
async def delete_project(project_id: str, member: dict = Depends(can_edit)):
    project = await get_project(project_id, member, edit=True)
    if member["role"] != "admin" and project["owner_id"] != member["user_id"]:
        raise HTTPException(status_code=403, detail="Only the owner or an admin can delete a project")
    # Soft delete: hidden everywhere, history kept for the audit trail
    await db.projects.update_one({"id": project_id}, {"$set": {"deleted_at": datetime.now(timezone.utc)}})
    return {"ok": True}


# ---------- GitHub exploration
async def _repo(project_id: str, member: dict) -> tuple[str, str, str, str]:
    p = await get_project(project_id, member)
    if not p.get("repo_url"):
        raise HTTPException(status_code=400, detail="No repository connected to this project")
    owner, name = github.parse_repo_url(p["repo_url"])
    return owner, name, p.get("branch", ""), decrypt(p.get("repo_token_enc", "")) if p.get("repo_token_enc") else ""


@router.post("/github/check")
async def check_repo(body: RepoCheckIn, member: dict = Depends(current_member)):
    """Validate a repo URL (+ optional token) and list its branches before saving."""
    token = body.github_token or ""
    if not token and body.project_id:
        p = await get_project(body.project_id, member)
        token = decrypt(p.get("repo_token_enc", "")) if p.get("repo_token_enc") else ""
    try:
        owner, name = github.parse_repo_url(body.repo_url)
        info = await github.repo_info(owner, name, token)
        return {"info": info, "branches": await github.branches(owner, name, token)}
    except github.GitHubError as exc:
        _gh_error(exc)


@router.get("/projects/{project_id}/github/overview")
async def repo_overview(project_id: str, member: dict = Depends(current_member)):
    owner, name, branch, token = await _repo(project_id, member)
    try:
        info = await github.repo_info(owner, name, token)
        branch = branch or info["default_branch"]
        paths = await github.tree(owner, name, branch, token)
        return {"info": info, "branch": branch, "branches": await github.branches(owner, name, token),
                "commits": await github.commits(owner, name, branch, token), "pulls": await github.pulls(owner, name, token),
                "file_count": len(paths), "files": paths[:1500], "important_files": github.pick_important_files(paths)}
    except github.GitHubError as exc:
        _gh_error(exc)


@router.get("/projects/{project_id}/github/changes")
async def repo_changes(project_id: str, kind: str, ref: str, member: dict = Depends(current_member)):
    owner, name, _, token = await _repo(project_id, member)
    try:
        return {"files": await github.changed_files(owner, name, "pr" if kind == "pr" else "commit", ref, token)}
    except github.GitHubError as exc:
        _gh_error(exc)


@router.get("/projects/{project_id}/github/file")
async def repo_file(project_id: str, path: str, member: dict = Depends(current_member)):
    owner, name, branch, token = await _repo(project_id, member)
    try:
        branch = branch or (await github.repo_info(owner, name, token))["default_branch"]
        return {"path": path, "content": await github.file_text(owner, name, path, branch, token)}
    except github.GitHubError as exc:
        _gh_error(exc)
