"""Runs Playwright on the server in an isolated folder per run.

Isolation rules:
- Each execution gets its own folder under backend/workspaces/<run_id>/<attempt>/.
- The child process gets a minimal environment (no API keys, no database URL).
- A hard timeout stops runaway tests.
"""

import asyncio
import base64
import json
import os
import re
import shutil
from pathlib import Path

from lib.security import redact

ROOT = Path(__file__).resolve().parent.parent
WORKSPACES = ROOT / "workspaces"
CRAWLER = ROOT / "tools" / "crawl.cjs"
PW_NODE_MODULES = Path(os.environ.get("PW_NODE_MODULES", "/app/tests/node_modules"))
BROWSERS_PATH = os.environ.get("PLAYWRIGHT_BROWSERS_PATH", "/pw-browsers")
RUN_TIMEOUT_S = 600
ANSI = re.compile(r"\x1b\[[0-9;]*m")


def _safe_env(extra: dict) -> dict:
    env = {"PATH": os.environ.get("PATH", ""), "HOME": "/tmp", "PLAYWRIGHT_BROWSERS_PATH": BROWSERS_PATH,
           "PW_NODE_MODULES": str(PW_NODE_MODULES), "CI": "1"}
    env.update(extra)
    return env


def available_browsers() -> dict:
    """Which Playwright browsers are installed on this server."""
    names = os.listdir(BROWSERS_PATH) if os.path.isdir(BROWSERS_PATH) else []
    return {
        "chromium": any(n.startswith("chromium") for n in names),
        "firefox": any(n.startswith("firefox") for n in names),
        "webkit": any(n.startswith("webkit") for n in names),
        "runner": (PW_NODE_MODULES / "@playwright" / "test").is_dir(),
    }


async def crawl(url: str, max_pages: int = 6) -> dict:
    """Visit the live application and collect real elements + locators."""
    if not available_browsers()["runner"]:
        return {"start": url, "error": "Playwright is not installed on this server", "pages": []}
    proc = await asyncio.create_subprocess_exec(
        "node", str(CRAWLER), url, str(max_pages), stdout=asyncio.subprocess.PIPE,
        stderr=asyncio.subprocess.PIPE, env=_safe_env({}), cwd="/tmp")
    try:
        out, _ = await asyncio.wait_for(proc.communicate(), timeout=180)
    except asyncio.TimeoutError:
        proc.kill()
        return {"start": url, "error": "Crawling the application timed out", "pages": []}
    try:
        return json.loads(out.decode() or "{}")
    except json.JSONDecodeError:
        return {"start": url, "error": "Crawler returned no data", "pages": []}


PLAYWRIGHT_CONFIG = """import { defineConfig, devices } from '@playwright/test';
import { ENV } from './config/env';

// Browser configuration: one project per browser. Pick browsers with --project=<name>.
export default defineConfig({
  testDir: './tests',
  timeout: 30_000,
  retries: 0,
  workers: 2,
  outputDir: './test-results',
  use: {
    baseURL: ENV.baseUrl,
    headless: true,
    screenshot: 'only-on-failure',
    video: 'retain-on-failure',
    trace: 'retain-on-failure',
  },
  projects: [
    { name: 'chromium', use: { ...devices['Desktop Chrome'] } },
    { name: 'firefox', use: { ...devices['Desktop Firefox'] } },
    { name: 'webkit', use: { ...devices['Desktop Safari'] } },
  ],
});
"""

ENV_CONFIG = """// Environment configuration: the app under test comes from the BASE_URL variable.
export const ENV = {
  baseUrl: process.env.BASE_URL || 'http://localhost:3000',
};
"""

TSCONFIG = '{ "compilerOptions": { "target": "ES2020", "module": "commonjs", "strict": false, "esModuleInterop": true } }\n'

BASE_FILES = {"playwright.config.ts": PLAYWRIGHT_CONFIG, "config/env.ts": ENV_CONFIG, "tsconfig.json": TSCONFIG}


def _walk_specs(suite: dict, out: list):
    for spec in suite.get("specs", []):
        for test in spec.get("tests", []):
            results = test.get("results") or [{}]
            res = results[-1]
            status = "passed" if test.get("status") in ("expected", "flaky") else (
                "skipped" if test.get("status") == "skipped" else "failed")
            err = res.get("error") or {}
            item = {"title": spec.get("title", ""), "file": spec.get("file", ""), "line": spec.get("line", 0),
                    "browser": test.get("projectName", ""), "status": status, "duration_ms": res.get("duration", 0),
                    "error": redact(ANSI.sub("", err.get("message") or "")[:3000]), "stack": redact(ANSI.sub("", err.get("stack") or "")[:2000]),
                    "screenshot": "", "evidence": []}
            for att in res.get("attachments", []):
                p = att.get("path")
                if not p or not os.path.exists(p):
                    continue
                if att.get("contentType") == "image/png" and not item["screenshot"]:
                    with open(p, "rb") as fh:
                        item["screenshot"] = base64.b64encode(fh.read()).decode()
                item["evidence"].append({"name": att.get("name", ""), "path": p, "type": att.get("contentType", "")})
            out.append(item)
    for child in suite.get("suites", []):
        _walk_specs(child, out)


async def run_tests(run_id: str, attempt: str, files: list[dict], base_url: str, browsers: list[str],
                    only_files: list[str] | None = None) -> dict:
    """Write the generated files into a fresh folder and execute them. Returns parsed results."""
    status = available_browsers()
    if not status["runner"]:
        raise RuntimeError("Playwright is not installed on this server, tests cannot run.")
    browsers = [b for b in browsers if status.get(b)]
    if not browsers:
        raise RuntimeError("None of the selected browsers is installed on this server.")
    work = WORKSPACES / run_id / attempt
    if work.exists():
        shutil.rmtree(work)
    work.mkdir(parents=True)
    for rel, content in {**BASE_FILES, **{f["path"]: f["content"] for f in files}}.items():
        target = (work / rel).resolve()
        if not str(target).startswith(str(work.resolve())):  # block path traversal from AI output
            continue
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_text(content)
    (work / "node_modules").symlink_to(PW_NODE_MODULES)
    report = work / "report.json"
    args = ["node", str(PW_NODE_MODULES / "@playwright" / "test" / "cli.js"), "test", "--reporter=json"]
    args += [f"--project={b}" for b in browsers]
    args += only_files or []
    proc = await asyncio.create_subprocess_exec(
        *args, cwd=str(work), stdout=asyncio.subprocess.PIPE, stderr=asyncio.subprocess.STDOUT,
        env=_safe_env({"BASE_URL": base_url, "PLAYWRIGHT_JSON_OUTPUT_NAME": str(report)}))
    try:
        out, _ = await asyncio.wait_for(proc.communicate(), timeout=RUN_TIMEOUT_S)
    except asyncio.TimeoutError:
        proc.kill()
        raise RuntimeError(f"Test execution exceeded {RUN_TIMEOUT_S} seconds and was stopped.")
    log = redact(ANSI.sub("", out.decode(errors="replace")))[-6000:]
    if not report.exists():
        raise RuntimeError("Playwright did not produce a report. Log: " + log[-800:])
    data = json.loads(report.read_text() or "{}")
    tests: list = []
    for s in data.get("suites", []):
        _walk_specs(s, tests)
    load_errors = [redact(e.get("message", "")[:1500]) for e in data.get("errors", [])]
    summary = {"total": len(tests), "passed": sum(t["status"] == "passed" for t in tests),
               "failed": sum(t["status"] == "failed" for t in tests), "skipped": sum(t["status"] == "skipped" for t in tests),
               "duration_ms": int((data.get("stats") or {}).get("duration", 0))}
    return {"browsers": browsers, "summary": summary, "tests": tests, "errors": load_errors, "log": log}
