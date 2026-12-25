"""The 12 QA agents. Each agent is one async function:

    async def agent(ctx) -> (output: dict, summary: str)

`ctx` is a dict with: run, project, outputs (results of earlier agents), feedback (reviewer comment,
if a human asked for modifications) and token (decrypted GitHub token, may be empty).
To add a new agent: write a function here and add a step for it in agents/pipeline.py STEPS.
"""

import difflib
import json
import re

from lib import github
from lib.llm import ask_json
from lib.metrics import compute_metrics
from lib.runner import crawl, run_tests
from lib.security import redact


def _fb(ctx) -> str:
    return f"\nHuman reviewer feedback to address: {ctx['feedback']}" if ctx.get("feedback") else ""


def _crawl_summary(outputs: dict) -> list:
    """Compact list of real pages + locators found on the live app (for prompts)."""
    pages = (outputs.get("discovery") or {}).get("crawl", {}).get("pages", [])
    return [{"url": p["url"], "title": p.get("title", ""),
             "elements": [{"role": e["role"], "name": e["name"], "locator": e["locator"], "type": e["type"]}
                          for e in p.get("elements", []) if e.get("locator")][:60]} for p in pages]


# ---------------------------------------------------------------- Agent 1
async def repository_discovery(ctx):
    project, token = ctx["project"], ctx["token"]
    repo_data: dict = {"connected": False}
    if project.get("repo_url"):
        owner, name = github.parse_repo_url(project["repo_url"])
        info = await github.repo_info(owner, name, token)
        branch = project.get("branch") or info["default_branch"]
        paths = await github.tree(owner, name, branch, token)
        picked = github.pick_important_files(paths)
        files = {p: redact(await github.file_text(owner, name, p, branch, token)) for p in picked}
        recent = await github.commits(owner, name, branch, token)
        changed = await github.changed_files(owner, name, "commit", recent[0]["sha"], token) if recent else []
        repo_data = {"connected": True, "info": info, "branch": branch, "file_count": len(paths),
                     "files_read": picked, "recent_commits": recent[:5],
                     "latest_changed_files": [c["filename"] for c in changed],
                     "test_files": [p for p in paths if re.search(r"(test|spec)", p, re.I)][:40]}
    else:
        files = {}
    site = await crawl(project["app_url"]) if project.get("app_url") else {"pages": [], "error": "No application URL"}
    result = await ask_json("Repository Discovery", (
        "You are the Repository Discovery Agent. Using the repository file tree sample, file contents and the "
        "live page crawl, describe the application. Return JSON keys: architecture_summary (string), "
        "tech_stack (list of strings), frontend (list), backend (list), apis (list of {method,path,purpose}), "
        "data_models (list of strings), configurations (list), dependencies (list), existing_tests (list), "
        "business_workflows (list of {name, description, pages}), risk_areas (list of strings)."),
        {"repo": {k: v for k, v in repo_data.items() if k != "info"}, "repo_info": repo_data.get("info"),
         "file_contents": files, "live_pages": [{"url": p["url"], "title": p.get("title"), "element_count": len(p.get("elements", []))}
                                               for p in site.get("pages", [])], "crawl_error": site.get("error")},
        ctx["run"]["id"])
    result.update({"repo": repo_data, "crawl": site})
    pages = len(site.get("pages", []))
    return result, f"Read {len(files)} key files of {repo_data.get('file_count', 0)}, crawled {pages} live page(s), found {len(result.get('business_workflows', []))} business workflows."


# ---------------------------------------------------------------- Agent 2
async def requirement_analysis(ctx):
    text = ctx["project"].get("requirements_text", "").strip()
    if not text:
        raise ValueError("No requirements were provided. Add them on the Requirements page and retry.")
    d = ctx["outputs"]["discovery"]
    result = await ask_json("Requirement Analysis", (
        "You are the Requirement Analysis Agent. Turn the user's requirements into clear, testable requirements. "
        "Return JSON: requirements (list of {id like 'REQ-1', title, description, acceptance_criteria (list), "
        "business_rules (list), priority high|medium|low, risk high|medium|low}), gaps (list of {issue, suggestion}) "
        "for missing or unclear requirements, assumptions (list)." + _fb(ctx)),
        {"requirements_text": text, "app_summary": d.get("architecture_summary"), "workflows": d.get("business_workflows")},
        ctx["run"]["id"])
    return result, f"{len(result.get('requirements', []))} requirements analysed, {len(result.get('gaps', []))} gaps or unclear points found."


# ---------------------------------------------------------------- Agent 3
async def test_planning(ctx):
    o = ctx["outputs"]
    result = await ask_json("Test Planning", (
        "You are the Test Planning Agent. Create a test plan. Return JSON: objective, scope_in (list), scope_out (list), "
        "test_types (list of {type: functional|regression|integration|negative|boundary|security, approach, requirement_ids}), "
        "techniques (list of {technique: boundary-value analysis|equivalence partitioning|decision table|pairwise|risk-based, where}), "
        "environments (list), entry_criteria (list), exit_criteria (list), risks (list of {risk, mitigation})." + _fb(ctx)),
        {"requirements": o["requirements"].get("requirements"), "risk_areas": o["discovery"].get("risk_areas"),
         "apis": o["discovery"].get("apis")}, ctx["run"]["id"])
    return result, f"Plan covers {len(result.get('test_types', []))} test types using {len(result.get('techniques', []))} design techniques."


# ---------------------------------------------------------------- Agent 4
async def test_scenarios(ctx):
    o = ctx["outputs"]
    result = await ask_json("Test Scenario", (
        "You are the Test Scenario Agent. Generate scenarios for every requirement: positive, negative, boundary, "
        "e2e, integration and edge cases. Return JSON: scenarios (list of {id like 'TS-1', title, "
        "type positive|negative|boundary|e2e|integration|edge, requirement_ids (list), technique, priority high|medium|low}). "
        "Aim for 12-25 scenarios." + _fb(ctx)),
        {"requirements": o["requirements"].get("requirements"), "plan_techniques": o["planning"].get("techniques"),
         "workflows": o["discovery"].get("business_workflows")}, ctx["run"]["id"])
    return result, f"{len(result.get('scenarios', []))} scenarios generated."


# ---------------------------------------------------------------- Agent 5
async def test_cases(ctx):
    o = ctx["outputs"]
    result = await ask_json("Test Case", (
        "You are the Test Case Agent. Convert each scenario into one or more detailed test cases. Use the real pages "
        "and elements of the live app. Return JSON: test_cases (list of {id like 'TC-1', scenario_id, requirement_ids (list), "
        "title, type, priority, preconditions (list), steps (list of strings), test_data (object), expected_result, "
        "automatable (boolean - true only if it can be automated in a browser against the live pages)}). Keep to at most 25 cases."
        + _fb(ctx)),
        {"scenarios": o["scenarios"].get("scenarios"), "requirements": o["requirements"].get("requirements"),
         "live_pages": _crawl_summary(o)}, ctx["run"]["id"], max_tokens=14000)
    cases = result.get("test_cases", [])
    return result, f"{len(cases)} test cases written, {sum(1 for c in cases if c.get('automatable'))} marked automatable."


# ---------------------------------------------------------------- Agent 6
async def coverage_analysis(ctx):
    o = ctx["outputs"]
    metrics = compute_metrics(o)
    result = await ask_json("Coverage Analysis", (
        "You are the Coverage Analysis Agent. Find what is NOT covered. Return JSON: missing_scenarios (list of "
        "{requirement_id, description, technique}), missing_combinations (list of strings, use pairwise/decision tables), "
        "untested_functionalities (list of strings, compare with app workflows and APIs), risk_notes (list of strings)."),
        {"requirements": o["requirements"].get("requirements"), "scenarios": o["scenarios"].get("scenarios"),
         "test_cases": [{k: c.get(k) for k in ("id", "title", "requirement_ids", "type")} for c in o["testcases"].get("test_cases", [])],
         "workflows": o["discovery"].get("business_workflows"), "apis": o["discovery"].get("apis"), "computed_metrics": metrics},
        ctx["run"]["id"])
    result["metrics"] = metrics
    req = metrics["requirement"]
    return result, f"Requirement coverage {req['display']}; {len(result.get('missing_scenarios', []))} missing scenarios identified."


# ---------------------------------------------------------------- Agent 7
async def playwright_automation(ctx):
    o, project = ctx["outputs"], ctx["project"]
    existing = project.get("suite_files") or []
    automatable = [c for c in o["testcases"].get("test_cases", []) if c.get("automatable")]
    if not automatable:
        raise ValueError("No automatable test cases were approved.")
    result = await ask_json("Playwright Automation", (
        "You are the Playwright Automation Agent. Write Playwright TypeScript tests using the Page Object Model.\n"
        "Folder rules: pages/<Name>Page.ts (one class per real page, constructor(page: Page), locators as readonly "
        "fields, small action methods), tests/<feature>.spec.ts (import { test, expect } from '@playwright/test'), "
        "fixtures/test-data.ts (export const testData), utils/helpers.ts (reusable functions). Import paths are relative "
        "(e.g. '../pages/LoginPage'). Use page.goto with paths relative to baseURL (baseURL is set in config).\n"
        "Every test title MUST start with its test case id, e.g. test('TC-3: login with valid user', ...).\n"
        "Use ONLY locators listed in live_pages - never invent selectors. If a test case cannot be mapped to real "
        "pages/elements, do NOT write a placeholder test: list it in mappings with status 'unresolved' and the reason.\n"
        "INCREMENTAL RULE: existing_files is the current suite. If a page object already exists, add new locators/methods "
        "to THAT file (return its full updated content, action 'updated'); create a new page/spec only for new pages or "
        "features (action 'created'). Do not return unchanged files. Add simple comments so freshers understand the code.\n"
        "Return JSON: files (list of {path, kind page|spec|data|util, action created|updated, content}), "
        "mappings (list of {test_case_id, status mapped|unresolved, spec_file, page_url, reason})." + _fb(ctx)),
        {"test_cases": automatable, "live_pages": _crawl_summary(o), "app_url": project.get("app_url"),
         "existing_files": existing}, ctx["run"]["id"], max_tokens=24000)
    suite = {f["path"]: f["content"] for f in existing}
    changed = []
    for f in result.get("files", []):
        path = str(f.get("path", "")).lstrip("/").replace("..", "")
        if not path.endswith(".ts") or not f.get("content"):
            continue
        action = "updated" if path in suite else "created"
        changed.append({"path": path, "kind": f.get("kind", ""), "action": action})
        suite[path] = f["content"]
    files = [{"path": p, "content": c} for p, c in sorted(suite.items())]
    maps = result.get("mappings", [])
    out = {"files": files, "changed": changed, "mappings": maps}
    unresolved = sum(1 for m in maps if m.get("status") == "unresolved")
    return out, f"{len(changed)} files created/updated ({len(files)} in suite); {len(maps) - unresolved} test cases mapped, {unresolved} unresolved."


# ---------------------------------------------------------------- Agent 8
def _tc_id(title: str) -> str:
    m = re.match(r"\s*(TC-\d+)", title or "")
    return m.group(1) if m else ""


async def test_execution(ctx):
    run, project = ctx["run"], ctx["project"]
    files = ctx["outputs"]["automation"]["files"]
    res = await run_tests(run["id"], "execution", files, project["app_url"], run.get("browsers") or ["chromium"])
    for t in res["tests"]:
        t["test_case_id"] = _tc_id(t["title"])
    s = res["summary"]
    if s["total"] == 0:
        raise RuntimeError("No tests were found or they could not compile. " + " | ".join(res["errors"])[:600])
    return res, f"Ran {s['total']} tests on {', '.join(res['browsers'])}: {s['passed']} passed, {s['failed']} failed."


# ---------------------------------------------------------------- Agent 9
def _files_map(ctx) -> dict:
    return {f["path"]: f["content"] for f in ctx["outputs"]["automation"]["files"]}


async def failure_analysis(ctx):
    failed = [t for t in ctx["outputs"]["execution"]["tests"] if t["status"] == "failed"]
    if not failed:
        return {"skipped": True, "analyses": []}, "No failures - nothing to analyse."
    files = _files_map(ctx)
    d = ctx["outputs"]["discovery"]
    result = await ask_json("Failure Analysis", (
        "You are the Failure Analysis Agent. For each failed test decide the most likely cause using the error, stack, "
        "test code, page objects and the real live-page locators. Return JSON: analyses (list of {test_title, browser, "
        "category application_defect|incorrect_test_script|locator_change|test_data|environment|timing, confidence 0-100, "
        "root_cause, evidence})."),
        {"failed_tests": [{k: t[k] for k in ("title", "browser", "file", "error", "stack")} for t in failed[:10]],
         "automation_files": files, "live_pages": _crawl_summary(ctx["outputs"]),
         "source_files_read": d.get("repo", {}).get("files_read", [])}, ctx["run"]["id"])
    cats = {}
    for a in result.get("analyses", []):
        cats[a.get("category", "unknown")] = cats.get(a.get("category", "unknown"), 0) + 1
    return result, f"Analysed {len(result.get('analyses', []))} failures: " + ", ".join(f"{v} {k.replace('_', ' ')}" for k, v in cats.items())


# ---------------------------------------------------------------- Agent 10
async def auto_fix(ctx):
    fa = ctx["outputs"]["failure_analysis"]
    if fa.get("skipped"):
        return {"skipped": True, "fixes": [], "app_defects": []}, "No failures - no fixes needed."
    files = _files_map(ctx)
    result = await ask_json("Auto Fix", (
        "You are the Auto Fix Agent. Propose fixes ONLY for automation files (pages/, tests/, fixtures/, utils/). "
        "Use only real locators from live_pages. For application defects do NOT write code changes; describe them in "
        "app_defects. Return JSON: fixes (list of {id like 'FIX-1', file, description, related_tests (list of titles), "
        "new_content (the full corrected file)}), app_defects (list of {title, description, suspected_location, "
        "suggested_change, severity high|medium|low})." + _fb(ctx)),
        {"analyses": fa.get("analyses"), "automation_files": files, "live_pages": _crawl_summary(ctx["outputs"])},
        ctx["run"]["id"], max_tokens=20000)
    fixes = []
    for f in result.get("fixes", []):
        path = f.get("file", "")
        if path not in files or not f.get("new_content"):
            continue  # only existing automation files may be patched
        diff = "".join(difflib.unified_diff(files[path].splitlines(True), f["new_content"].splitlines(True),
                                            fromfile=f"a/{path}", tofile=f"b/{path}"))
        fixes.append({**f, "diff": diff, "applied": False})
    out = {"fixes": fixes, "app_defects": result.get("app_defects", [])}
    return out, f"{len(fixes)} script fixes proposed, {len(out['app_defects'])} possible application defects reported (never auto-applied)."


# ---------------------------------------------------------------- Agent 11
async def validation(ctx):
    fixes = [f for f in ctx["outputs"].get("autofix", {}).get("fixes", []) if f.get("applied")]
    if not fixes:
        return {"skipped": True}, "No approved fixes to validate."
    run, project = ctx["run"], ctx["project"]
    files = ctx["outputs"]["automation"]["files"]
    spec_files = sorted({f["file"] for f in fixes if f["file"].startswith("tests/")})
    before = {(t["title"], t["browser"]): t["status"] for t in ctx["outputs"]["execution"]["tests"]}
    res = await run_tests(run["id"], "validation", files, project["app_url"], run.get("browsers") or ["chromium"],
                          only_files=spec_files or None)
    for t in res["tests"]:
        t["test_case_id"] = _tc_id(t["title"])
        t["before"] = before.get((t["title"], t["browser"]), "new")
    fixed = sum(1 for t in res["tests"] if t["before"] == "failed" and t["status"] == "passed")
    still = sum(1 for t in res["tests"] if t["status"] == "failed")
    res["fixed_count"], res["still_failing"] = fixed, still
    return res, f"Re-ran {res['summary']['total']} tests: {fixed} now pass after the fix, {still} still failing."


# ---------------------------------------------------------------- Agent 12
async def reporting(ctx):
    o = ctx["outputs"]
    metrics = compute_metrics(o, ctx.get("previous_outputs"))
    ex = o.get("execution", {}).get("summary", {})
    result = await ask_json("Reporting", (
        "You are the Reporting Agent. Write the final QA assessment based only on the measured data given. Never claim "
        "coverage that is marked not measured. Return JSON: executive_summary (string), quality_assessment "
        "({score 0-100, rating Excellent|Good|Fair|Poor, rationale}), key_risks (list), recommendations (list)."),
        {"metrics": metrics, "execution": ex, "validation": o.get("validation", {}).get("summary"),
         "failure_categories": [a.get("category") for a in o.get("failure_analysis", {}).get("analyses", [])],
         "app_defects": o.get("autofix", {}).get("app_defects", []),
         "requirement_gaps": o.get("requirements", {}).get("gaps", []),
         "coverage_gaps": {k: o.get("coverage", {}).get(k) for k in ("missing_scenarios", "untested_functionalities")}},
        ctx["run"]["id"])
    result["metrics"] = metrics
    return result, f"Final report ready. Quality score {result.get('quality_assessment', {}).get('score', '-')}/100."


AGENTS = {
    "discovery": repository_discovery, "requirements": requirement_analysis, "planning": test_planning,
    "scenarios": test_scenarios, "testcases": test_cases, "coverage": coverage_analysis,
    "automation": playwright_automation, "execution": test_execution, "failure_analysis": failure_analysis,
    "autofix": auto_fix, "validation": validation, "reporting": reporting,
}

_ = json  # keeps json import for future prompt debugging
