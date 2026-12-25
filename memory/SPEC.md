# QA Mitra – Multi-Agentic QA Studio (SPEC)

## What it does
Users sign in (Clerk email+password / Google), create a project (GitHub repo URL + branch + optional PAT for private repos,
application URL, requirements text) or load a sample, then click **Start QA Workflow**. 12 agents run in sequence with
human approval gates; outputs are shown per menu page. Final report downloadable as HTML/PDF/Excel.

## Stack (deviation from request, agreed with user)
FastAPI + MongoDB + React/TS (Vite). Instead of LangGraph/Postgres/pgvector/Langfuse/Docker: a small state-machine
pipeline (`backend/agents/pipeline.py`), Mongo persistence, per-call AI logging in `agent_logs` (shown on Reports page).
AI: user's own OpenAI key (`OPENAI_API_KEY` backend secret), model selectable on Settings (default env OPENAI_MODEL=gpt-4.1),
chat.completions JSON mode in `backend/lib/llm.py`.

## Workflow steps (runs.steps)
discovery(1) → requirements(2) → planning(3) → **gate_plan** → scenarios(4) → testcases(5) → coverage(6) → **gate_testcases**
→ automation(7) → **gate_automation** → **gate_execution** (browser choice) → execution(8) → failure_analysis(9) → autofix(10)
→ **gate_fixes** (select fix ids) → validation(11) → reporting(12).
Gate decisions: approve / reject (comment required) / request_changes (comment required, re-runs the reviewed agents with feedback).
Step statuses: pending, in_progress, completed, failed, waiting_for_approval. Failed step → Retry button.

## Key details
- Discovery reads GitHub tree + ~22 ranked key files (not just README), recent commits, changed files; crawls the live app
  with Playwright (`backend/tools/crawl.cjs`) to collect real locators. Automation must only use crawled locators; unmappable
  test cases are listed as `unresolved` (no placeholder tests).
- POM suite: pages/*.ts, tests/*.spec.ts, fixtures/test-data.ts, utils/helpers.ts + fixed playwright.config.ts & config/env.ts.
  Approved suite saved to `project.suite_files`; next runs update existing page files / add new ones (incremental).
- Execution: isolated folder `backend/workspaces/<run_id>/<attempt>`, minimal env, 600s timeout, JSON reporter, failure screenshots
  (base64), video/trace downloadable via `/api/runs/{id}/evidence`. Only Chromium is installed on this server (Firefox/WebKit shown disabled).
- Fixes only patch automation files; app defects are report-only.
- Coverage (`backend/lib/metrics.py`): requirement, scenario, test case (executed), automation, risk, regression (needs previous run);
  statement/branch always "Not measured".
- Security: GitHub token Fernet-encrypted (`TOKEN_ENC_KEY`), never returned; `redact()` masks secrets in prompts/logs/reports;
  AI prompt treats repo content as untrusted.

## Roles (`backend/lib/roles.py`)
admin (ADMIN_EMAIL=praveen@qamitra.com on first verified sign-in), qa_engineer (default), viewer (read-only).
Project access: admin all; others own projects or projects whose `member_emails` contains their email. Users page in Settings (admin).
Projects are soft-deleted (`deleted_at`).

## Samples (`backend/lib/samples.py`)
saucedemo (github.com/saucelabs/sample-app-web → https://www.saucedemo.com), todomvc (github.com/tastejs/todomvc → https://demo.playwright.dev/todomvc/).

## Main API (all under /api, Bearer Clerk token)
GET /me, /system/status, PUT /settings, POST /settings/test-ai, GET /users, PATCH /users/{id}/role,
GET/POST /projects, GET/PUT/DELETE /projects/{id}, GET /samples, POST /samples/{key}, POST /github/check,
GET /projects/{id}/github/overview|changes|file, POST /projects/{id}/runs, GET /projects/{id}/runs, GET /projects/{id}/runs/latest,
GET /runs/{id}, POST /runs/{id}/gates/{gate}, POST /runs/{id}/retry|stop, GET /runs/{id}/evidence, GET /runs/{id}/agent-logs,
GET /projects/{id}/audit, GET /runs/{id}/report/{html|pdf|xlsx}.
