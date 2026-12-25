"""Request/response models. Mirrored by hand in frontend/src/lib/types.ts - keep both in sync."""

from datetime import datetime, timezone
from typing import Any, Literal

from pydantic import BaseModel, Field, field_validator


class UtcModel(BaseModel):
    """Mongo returns naive datetimes (always UTC): mark them as UTC so the browser shows the right time."""

    @field_validator("*", mode="after")
    @classmethod
    def _utc(cls, v):
        if isinstance(v, datetime) and v.tzinfo is None:
            return v.replace(tzinfo=timezone.utc)
        return v


# ---------- projects
class ProjectIn(BaseModel):
    name: str = Field(min_length=1, max_length=120)
    repo_url: str = ""
    branch: str = ""
    app_url: str = ""
    requirements_text: str = Field(default="", max_length=30000)
    member_emails: list[str] = []
    github_token: str | None = None  # write-only: never returned


class ProjectPatch(BaseModel):
    name: str | None = None
    repo_url: str | None = None
    branch: str | None = None
    app_url: str | None = None
    requirements_text: str | None = Field(default=None, max_length=30000)
    member_emails: list[str] | None = None
    github_token: str | None = None
    clear_token: bool = False


class Project(UtcModel):
    id: str
    name: str
    owner_id: str
    owner_email: str = ""
    repo_url: str = ""
    branch: str = ""
    app_url: str = ""
    requirements_text: str = ""
    member_emails: list[str] = []
    has_token: bool = False
    repo_private: bool = False
    suite_file_count: int = 0
    created_at: datetime


class RepoCheckIn(BaseModel):
    repo_url: str
    github_token: str | None = None
    project_id: str | None = None  # reuse the saved token of this project


# ---------- runs
class Step(UtcModel):
    key: str
    title: str
    kind: Literal["agent", "gate"]
    agent: int
    description: str
    status: Literal["pending", "in_progress", "completed", "failed", "waiting_for_approval"]
    summary: str = ""
    error: str = ""
    started_at: datetime | None = None
    finished_at: datetime | None = None


class Run(UtcModel):
    id: str
    project_id: str
    status: Literal["running", "waiting", "completed", "failed", "rejected", "stopped"]
    created_at: datetime
    finished_at: datetime | None = None
    created_by: str = ""
    browsers: list[str] = []
    steps: list[Step]
    outputs: dict[str, Any] = {}
    feedback: dict[str, str] = {}


class RunSummary(UtcModel):
    id: str
    status: str
    created_at: datetime
    created_by: str = ""
    passed: int = 0
    failed: int = 0
    total: int = 0


class DecisionIn(BaseModel):
    decision: Literal["approve", "reject", "request_changes"]
    comment: str = Field(default="", max_length=2000)
    browsers: list[Literal["chromium", "firefox", "webkit"]] = []
    fix_ids: list[str] = []


class AuditEntry(UtcModel):
    id: str
    run_id: str = ""
    actor: str
    action: str
    detail: str = ""
    at: datetime


class AgentLog(UtcModel):
    agent: str
    model: str
    prompt_tokens: int = 0
    completion_tokens: int = 0
    duration_ms: int = 0
    at: datetime


# ---------- settings / users
class Me(BaseModel):
    user_id: str
    email: str = ""
    name: str = ""
    role: str


class SettingsIn(BaseModel):
    openai_model: str = Field(min_length=2, max_length=80)


class SystemStatus(BaseModel):
    ai_configured: bool
    openai_model: str
    browsers: dict[str, bool]
    github_api: bool


class RoleIn(BaseModel):
    role: str


class Sample(BaseModel):
    key: str
    name: str
    description: str
    repo_url: str
    branch: str
    app_url: str
    requirements_text: str
