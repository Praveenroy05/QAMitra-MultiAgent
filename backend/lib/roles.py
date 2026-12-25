"""Who is signed in and what they may do.

Roles (highest first):
  admin       - everything, incl. managing users and seeing every project
  qa_engineer - create projects, run workflows, approve stages
  viewer      - read-only access to projects shared with them
The role is always read from the database, never from the token or request body.
"""

import os

import requests
from fastapi import Depends, HTTPException
from pymongo import ReturnDocument
from pymongo.errors import DuplicateKeyError
from starlette.concurrency import run_in_threadpool

from clerk_auth import require_user
from lib.db import db

ROLES = ["admin", "qa_engineer", "viewer"]
DEFAULT_ROLE = "qa_engineer"
RETIRED_ROLES: dict[str, str] = {}
RANK = {r: len(ROLES) - i for i, r in enumerate(ROLES)}

ENV = "live" if os.environ.get("CLERK_PUBLISHABLE_KEY", "").startswith("pk_live_") else "preview"
IN_ENV = {"env": {"$in": [ENV, None]}}


def effective_role(role) -> str:
    role = RETIRED_ROLES.get(role, role)
    return role if role in ROLES else DEFAULT_ROLE


def _clerk_profile(user_id: str) -> dict:
    """One Clerk lookup on first sign-in: verified email + whether it is an admin email."""
    admins = {e.strip().lower() for e in os.environ.get("ADMIN_EMAIL", "").split(",") if e.strip()}
    r = requests.get(
        f"https://api.clerk.com/v1/users/{user_id}", timeout=10,
        headers={"Authorization": f"Bearer {os.environ['CLERK_SECRET_KEY']}", "User-Agent": "emergent-app"},
    )
    r.raise_for_status()
    data = r.json()
    verified = [e["email_address"].lower() for e in data.get("email_addresses", [])
                if (e.get("verification") or {}).get("status") == "verified"]
    name = " ".join(x for x in [data.get("first_name"), data.get("last_name")] if x)
    return {"email": verified[0] if verified else "", "name": name, "is_admin": any(e in admins for e in verified)}


async def current_member(user: dict = Depends(require_user)) -> dict:
    uid = user["user_id"]
    member = await db.users.find_one({"user_id": uid}, {"_id": 0})
    if member is None or not member.get("role") or "email" not in member:
        profile = await run_in_threadpool(_clerk_profile, uid)
        role = "admin" if profile["is_admin"] else DEFAULT_ROLE
        await db.users.update_one({"user_id": uid, "role": {"$in": [None, ""]}}, {"$set": {"role": role}})
        try:
            member = await db.users.find_one_and_update(
                {"user_id": uid},
                {"$setOnInsert": {"user_id": uid, "role": role},
                 "$set": {"email": profile["email"], "name": profile["name"]}},
                upsert=True, projection={"_id": 0}, return_document=ReturnDocument.AFTER)
        except DuplicateKeyError:
            member = await db.users.find_one({"user_id": uid}, {"_id": 0})
    if member.get("env") != ENV:
        await db.users.update_one({"user_id": uid}, {"$set": {"env": ENV}})
    return {**member, "env": ENV, "role": effective_role(member["role"])}


def require_role(*roles: str):
    async def check(member: dict = Depends(current_member)) -> dict:
        if member["role"] not in roles:
            raise HTTPException(status_code=403, detail="Your role does not allow this action")
        return member
    return check


# Shortcuts used by the routers
can_edit = require_role("admin", "qa_engineer")


def project_scope(member: dict) -> dict:
    """Mongo filter: projects this member may see (repository access control)."""
    if member["role"] == "admin":
        return {"deleted_at": None}
    return {"deleted_at": None, "$or": [{"owner_id": member["user_id"]}, {"member_emails": member.get("email") or "__none__"}]}
