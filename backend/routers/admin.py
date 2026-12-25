"""Signed-in user, users & roles (admin), settings and system status."""

import os

import httpx
from fastapi import APIRouter, Depends, HTTPException

from lib.db import db
from lib.llm import AIError, ai_configured, ask_json, current_model
from lib.roles import IN_ENV, RANK, ROLES, current_member, effective_role, require_role
from lib.runner import available_browsers
from models.schemas import Me, RoleIn, SettingsIn, SystemStatus

router = APIRouter()


@router.get("/me", response_model=Me)
async def me(member: dict = Depends(current_member)):
    return member


@router.get("/system/status", response_model=SystemStatus)
async def system_status(member: dict = Depends(current_member)):
    try:
        async with httpx.AsyncClient(timeout=8) as c:
            gh = (await c.get("https://api.github.com/rate_limit")).status_code == 200
    except httpx.HTTPError:
        gh = False
    return {"ai_configured": ai_configured(), "openai_model": await current_model(),
            "browsers": available_browsers(), "github_api": gh}


@router.put("/settings", response_model=SystemStatus)
async def update_settings(body: SettingsIn, member: dict = Depends(require_role("admin"))):
    await db.settings.update_one({"key": "openai_model"}, {"$set": {"value": body.openai_model.strip()}}, upsert=True)
    return await system_status(member)


@router.post("/settings/test-ai")
async def test_ai(member: dict = Depends(require_role("admin", "qa_engineer"))):
    """Make one tiny real call so the user knows the key and model work."""
    try:
        res = await ask_json("Connection Test", 'Reply with {"ok": true, "message": "<one short greeting>"}', {"ping": 1})
    except AIError as exc:
        raise HTTPException(status_code=400, detail=str(exc))
    return {"ok": bool(res.get("ok")), "message": str(res.get("message", ""))[:200], "model": await current_model()}


@router.get("/users")
async def list_users(admin: dict = Depends(require_role("admin"))):
    people = await db.users.find(IN_ENV, {"_id": 0}).to_list(1000)
    return {"roles": [r for r in ROLES if RANK[r] <= RANK[admin["role"]]],
            "users": [{**p, "role": effective_role(p.get("role"))} for p in people]}


@router.patch("/users/{user_id}/role")
async def set_role(user_id: str, body: RoleIn, admin: dict = Depends(require_role("admin"))):
    if body.role not in ROLES or RANK[body.role] > RANK[admin["role"]]:
        raise HTTPException(status_code=403, detail="Not allowed")
    target = await db.users.find_one({"user_id": user_id, **IN_ENV}, {"_id": 0})
    if target is None:
        raise HTTPException(status_code=404, detail="Not found")
    if (effective_role(target.get("role")) == "admin" and body.role != "admin"
            and await db.users.count_documents({"role": "admin", **IN_ENV}) <= 1):
        raise HTTPException(status_code=409, detail="Keep at least one admin")
    await db.users.update_one({"user_id": user_id}, {"$set": {"role": body.role}})
    return {"user_id": user_id, "role": body.role}


_ = os
