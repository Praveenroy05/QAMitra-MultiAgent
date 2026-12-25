"""Coverage metrics computed from real data only. Anything we could not measure is reported
as `measured: False` with the reason - we never show a number we did not collect."""


def _pct(num: int, den: int, label: str, note: str = "") -> dict:
    if den == 0:
        return {"label": label, "measured": False, "value": None, "display": "Not measured",
                "covered": 0, "total": 0, "note": note or "Nothing to measure yet"}
    v = round(100 * num / den, 1)
    return {"label": label, "measured": True, "value": v, "display": f"{v}%", "covered": num, "total": den, "note": note}


def _not_measured(label: str, note: str) -> dict:
    return {"label": label, "measured": False, "value": None, "display": "Not measured", "covered": 0, "total": 0, "note": note}


def compute_metrics(outputs: dict, previous_outputs: dict | None = None) -> dict:
    reqs = (outputs.get("requirements") or {}).get("requirements", [])
    scenarios = (outputs.get("scenarios") or {}).get("scenarios", [])
    cases = (outputs.get("testcases") or {}).get("test_cases", [])
    mappings = (outputs.get("automation") or {}).get("mappings", [])
    tests = (outputs.get("execution") or {}).get("tests", [])

    req_with_tc = {r for c in cases for r in (c.get("requirement_ids") or [])}
    scen_with_tc = {c.get("scenario_id") for c in cases}
    high_risk = [r for r in reqs if str(r.get("risk", "")).lower() == "high"]
    mapped_ids = {m.get("test_case_id") for m in mappings if m.get("status") == "mapped"}
    executed_ids = {t.get("test_case_id") for t in tests if t.get("test_case_id")}
    case_ids = {c.get("id") for c in cases}

    metrics = {
        "requirement": _pct(sum(1 for r in reqs if r.get("id") in req_with_tc), len(reqs), "Requirement coverage",
                            "Requirements with at least one test case"),
        "scenario": _pct(sum(1 for s in scenarios if s.get("id") in scen_with_tc), len(scenarios), "Test scenario coverage",
                         "Scenarios turned into test cases"),
        "test_case": _pct(len(case_ids & executed_ids), len(case_ids), "Test case coverage", "Test cases actually executed")
        if tests else _not_measured("Test case coverage", "Tests have not been executed yet"),
        "automation": _pct(len(case_ids & mapped_ids), len(case_ids), "Automation coverage",
                           "Test cases with a real Playwright test") if mappings else _not_measured("Automation coverage", "No automation generated yet"),
        "statement": _not_measured("Code statement coverage", "Requires instrumenting the application build (e.g. Istanbul/coverage.py); not collected"),
        "branch": _not_measured("Code branch coverage", "Requires instrumenting the application build; not collected"),
        "risk": _pct(sum(1 for r in high_risk if r.get("id") in req_with_tc), len(high_risk), "Risk-based coverage",
                     "High-risk requirements with test cases"),
    }
    prev_tests = {t["title"] for t in (previous_outputs or {}).get("execution", {}).get("tests", [])}
    if prev_tests and tests:
        now = {t["title"] for t in tests}
        metrics["regression"] = _pct(len(prev_tests & now), len(prev_tests), "Regression coverage",
                                     "Previous run's tests re-executed in this run")
    else:
        metrics["regression"] = _not_measured("Regression coverage", "Needs a previous executed run of this project")
    measured = [m["value"] for m in metrics.values() if m["measured"]]
    metrics["overall"] = {"label": "Overall coverage", "measured": bool(measured),
                          "value": round(sum(measured) / len(measured), 1) if measured else None,
                          "display": f"{round(sum(measured) / len(measured), 1)}%" if measured else "Not measured",
                          "note": f"Average of {len(measured)} measured metrics"}
    return metrics
