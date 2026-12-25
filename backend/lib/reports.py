"""Builds the final QA report in HTML, PDF and Excel from a run's real data.
Secrets are never included: the project token is not passed in and all text is redacted."""

import base64
import html
import io

from openpyxl import Workbook
from openpyxl.styles import Font, PatternFill
from reportlab.lib import colors
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import getSampleStyleSheet
from reportlab.lib.units import cm
from reportlab.platypus import Image, PageBreak, Paragraph, SimpleDocTemplate, Spacer, Table, TableStyle

from lib.metrics import compute_metrics
from lib.security import redact


def collect(project: dict, run: dict) -> dict:
    """Everything a report needs, in one plain dict."""
    o = run.get("outputs", {})
    rep = o.get("reporting", {})
    return {
        "project": {"name": project["name"], "repo_url": project.get("repo_url", ""), "branch": project.get("branch", ""),
                    "app_url": project.get("app_url", "")},
        "run": {"id": run["id"], "status": run["status"], "created_at": str(run["created_at"])[:19], "by": run.get("created_by", ""),
                "browsers": ", ".join(run.get("browsers", []))},
        "repo": o.get("discovery", {}).get("repo", {}).get("info", {}),
        "architecture": o.get("discovery", {}).get("architecture_summary", ""),
        "requirements": o.get("requirements", {}).get("requirements", []),
        "req_gaps": o.get("requirements", {}).get("gaps", []),
        "plan": o.get("planning", {}),
        "scenarios": o.get("scenarios", {}).get("scenarios", []),
        "test_cases": o.get("testcases", {}).get("test_cases", []),
        "mappings": o.get("automation", {}).get("mappings", []),
        "execution": o.get("execution", {}),
        "validation": o.get("validation", {}),
        "analyses": o.get("failure_analysis", {}).get("analyses", []),
        "fixes": o.get("autofix", {}).get("fixes", []),
        "defects": o.get("autofix", {}).get("app_defects", []),
        "metrics": rep.get("metrics") or compute_metrics(o),
        "summary": rep.get("executive_summary", "Report agent has not run yet - partial report."),
        "quality": rep.get("quality_assessment", {}),
        "recommendations": rep.get("recommendations", []),
        "steps": [(s["title"], s["status"], s.get("summary") or s.get("error", "")) for s in run["steps"]],
    }


def _e(v) -> str:
    return html.escape(redact(str(v if v is not None else "")))


def _table(headers, rows) -> str:
    th = "".join(f"<th>{_e(h)}</th>" for h in headers)
    trs = "".join("<tr>" + "".join(f"<td>{_e(c)}</td>" for c in r) + "</tr>" for r in rows)
    return f"<table><thead><tr>{th}</tr></thead><tbody>{trs or '<tr><td colspan=99>None</td></tr>'}</tbody></table>"


def build_html(d: dict) -> str:
    m = d["metrics"]
    ex = d["execution"].get("summary", {})
    tests = d["execution"].get("tests", [])
    shots = "".join(
        f"<figure><img src='data:image/png;base64,{t['screenshot']}'/><figcaption>{_e(t['title'])} ({_e(t['browser'])})</figcaption></figure>"
        for t in tests if t.get("screenshot"))[:6_000_000]
    q = d["quality"]
    return f"""<!doctype html><html><head><meta charset='utf-8'><title>QA Mitra Report - {_e(d['project']['name'])}</title>
<style>body{{font-family:Arial,sans-serif;margin:32px;color:#0f172a}}h1{{color:#0369a1}}h2{{border-bottom:2px solid #e2e8f0;padding-bottom:4px;margin-top:32px}}
table{{border-collapse:collapse;width:100%;font-size:13px;margin:8px 0}}td,th{{border:1px solid #cbd5e1;padding:6px;text-align:left;vertical-align:top}}th{{background:#f1f5f9}}
.kpi{{display:inline-block;border:1px solid #cbd5e1;border-radius:8px;padding:10px 16px;margin:4px}}figure{{display:inline-block;width:45%;margin:8px}}img{{width:100%;border:1px solid #cbd5e1}}</style></head><body>
<h1>QA Mitra - Final QA Report</h1><p><b>Project:</b> {_e(d['project']['name'])} &nbsp; <b>Run:</b> {_e(d['run']['id'][:8])} &nbsp; <b>Date:</b> {_e(d['run']['created_at'])} &nbsp; <b>Status:</b> {_e(d['run']['status'])}</p>
<h2>1. Project summary</h2><p>{_e(d['summary'])}</p>
<p><b>Quality score:</b> {_e(q.get('score', '-'))}/100 ({_e(q.get('rating', '-'))}) - {_e(q.get('rationale', ''))}</p>
<h2>2. Repository information</h2>{_table(['Field', 'Value'], [['Repository', d['project']['repo_url']], ['Branch', d['project']['branch'] or d['repo'].get('default_branch', '')], ['Application URL', d['project']['app_url']], ['Language', d['repo'].get('language', '')], ['Architecture', d['architecture']]])}
<h2>3. Coverage metrics</h2>{''.join(f"<span class='kpi'><b>{_e(v['label'])}</b><br>{_e(v['display'])}</span>" for v in m.values())}
{_table(['Metric', 'Value', 'Covered / Total', 'Note'], [[v['label'], v['display'], f"{v.get('covered', 0)}/{v.get('total', 0)}", v.get('note', '')] for v in m.values()])}
<h2>4. Requirements</h2>{_table(['ID', 'Title', 'Priority', 'Risk', 'Acceptance criteria'], [[r.get('id'), r.get('title'), r.get('priority'), r.get('risk'), '; '.join(r.get('acceptance_criteria', []))] for r in d['requirements']])}
<h3>Requirement gaps</h3>{_table(['Issue', 'Suggestion'], [[g.get('issue'), g.get('suggestion')] for g in d['req_gaps']])}
<h2>5. Test plan</h2><p>{_e(d['plan'].get('objective', ''))}</p>{_table(['Test type', 'Approach'], [[t.get('type'), t.get('approach')] for t in d['plan'].get('test_types', [])])}
<h2>6. Test scenarios</h2>{_table(['ID', 'Title', 'Type', 'Requirements', 'Technique'], [[s.get('id'), s.get('title'), s.get('type'), ', '.join(s.get('requirement_ids', [])), s.get('technique')] for s in d['scenarios']])}
<h2>7. Test cases</h2>{_table(['ID', 'Title', 'Steps', 'Expected', 'Automatable'], [[c.get('id'), c.get('title'), ' > '.join(c.get('steps', [])), c.get('expected_result'), c.get('automatable')] for c in d['test_cases']])}
<h3>Automation mapping</h3>{_table(['Test case', 'Status', 'Spec file', 'Reason'], [[x.get('test_case_id'), x.get('status'), x.get('spec_file'), x.get('reason')] for x in d['mappings']])}
<h2>8. Playwright execution results</h2><p>Total {ex.get('total', 0)} | Passed {ex.get('passed', 0)} | Failed {ex.get('failed', 0)} | Skipped {ex.get('skipped', 0)} | Browsers: {_e(d['run']['browsers'])}</p>
{_table(['Test', 'Browser', 'Status', 'Duration (ms)', 'Error'], [[t['title'], t['browser'], t['status'], t['duration_ms'], t['error'][:300]] for t in tests])}
<h3>Screenshots and execution evidence</h3>{shots or '<p>No failure screenshots.</p>'}
<h2>9. Failure analysis</h2>{_table(['Test', 'Category', 'Confidence', 'Root cause'], [[a.get('test_title'), a.get('category'), a.get('confidence'), a.get('root_cause')] for a in d['analyses']])}
<h2>10. Defect details</h2>{_table(['Title', 'Severity', 'Location', 'Suggested change'], [[x.get('title'), x.get('severity'), x.get('suspected_location'), x.get('suggested_change')] for x in d['defects']])}
<h2>11. Proposed fixes</h2>{_table(['ID', 'File', 'Description', 'Applied'], [[f.get('id'), f.get('file'), f.get('description'), 'Yes' if f.get('applied') else 'No'] for f in d['fixes']])}
<p>Validation: {_e(d['validation'].get('fixed_count', '-'))} fixed, {_e(d['validation'].get('still_failing', '-'))} still failing.</p>
<h2>12. Final quality assessment</h2><ul>{''.join(f'<li>{_e(r)}</li>' for r in d['recommendations'])}</ul>
<h3>Workflow steps</h3>{_table(['Step', 'Status', 'Output'], d['steps'])}
<p style='color:#64748b'>Code statement/branch coverage is shown only when measured. Generated by QA Mitra.</p></body></html>"""


def build_pdf(d: dict) -> bytes:
    buf = io.BytesIO()
    doc = SimpleDocTemplate(buf, pagesize=A4, leftMargin=1.5 * cm, rightMargin=1.5 * cm, topMargin=1.5 * cm, bottomMargin=1.5 * cm)
    st = getSampleStyleSheet()
    small = st["BodyText"].clone("small", fontSize=7.5, leading=9)
    P = lambda t, s=small: Paragraph(html.escape(redact(str(t if t is not None else ""))), s)  # noqa: E731

    def tbl(headers, rows, widths=None):
        data = [[P(h) for h in headers]] + [[P(c) for c in r] for r in rows] if rows else [[P(h) for h in headers], [P("None")] + [P("")] * (len(headers) - 1)]
        t = Table(data, colWidths=widths, repeatRows=1)
        t.setStyle(TableStyle([("GRID", (0, 0), (-1, -1), 0.3, colors.grey), ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#e0f2fe")),
                               ("VALIGN", (0, 0), (-1, -1), "TOP")]))
        return t

    ex = d["execution"].get("summary", {})
    q = d["quality"]
    s = [Paragraph("QA Mitra - Final QA Report", st["Title"]),
         P(f"Project: {d['project']['name']} | Run {d['run']['id'][:8]} | {d['run']['created_at']} | Status: {d['run']['status']}", st["BodyText"]),
         Paragraph("Project summary", st["Heading2"]), P(d["summary"], st["BodyText"]),
         P(f"Quality score: {q.get('score', '-')}/100 ({q.get('rating', '-')}) - {q.get('rationale', '')}", st["BodyText"]),
         Paragraph("Repository information", st["Heading2"]),
         tbl(["Field", "Value"], [["Repository", d["project"]["repo_url"]], ["Application URL", d["project"]["app_url"]],
                                  ["Architecture", d["architecture"]]], [4 * cm, 13.5 * cm]),
         Paragraph("Coverage metrics", st["Heading2"]),
         tbl(["Metric", "Value", "Covered/Total", "Note"], [[v["label"], v["display"], f"{v.get('covered', 0)}/{v.get('total', 0)}", v.get("note", "")] for v in d["metrics"].values()]),
         Paragraph("Requirements", st["Heading2"]),
         tbl(["ID", "Title", "Priority", "Risk"], [[r.get("id"), r.get("title"), r.get("priority"), r.get("risk")] for r in d["requirements"]]),
         Paragraph("Test plan", st["Heading2"]), P(d["plan"].get("objective", ""), st["BodyText"]),
         tbl(["Type", "Approach"], [[t.get("type"), t.get("approach")] for t in d["plan"].get("test_types", [])], [4 * cm, 13.5 * cm]),
         Paragraph("Test scenarios", st["Heading2"]),
         tbl(["ID", "Title", "Type", "Technique"], [[x.get("id"), x.get("title"), x.get("type"), x.get("technique")] for x in d["scenarios"]]),
         Paragraph("Test cases", st["Heading2"]),
         tbl(["ID", "Title", "Expected", "Auto"], [[c.get("id"), c.get("title"), c.get("expected_result"), c.get("automatable")] for c in d["test_cases"]], [1.6 * cm, 6 * cm, 8 * cm, 1.9 * cm]),
         Paragraph("Playwright execution results", st["Heading2"]),
         P(f"Total {ex.get('total', 0)} | Passed {ex.get('passed', 0)} | Failed {ex.get('failed', 0)} | Browsers: {d['run']['browsers']}", st["BodyText"]),
         tbl(["Test", "Browser", "Status", "Error"], [[t["title"], t["browser"], t["status"], t["error"][:250]] for t in d["execution"].get("tests", [])], [6 * cm, 2 * cm, 1.8 * cm, 7.7 * cm]),
         Paragraph("Failure analysis", st["Heading2"]),
         tbl(["Test", "Category", "Root cause"], [[a.get("test_title"), a.get("category"), a.get("root_cause")] for a in d["analyses"]]),
         Paragraph("Defects", st["Heading2"]),
         tbl(["Title", "Severity", "Suggested change"], [[x.get("title"), x.get("severity"), x.get("suggested_change")] for x in d["defects"]]),
         Paragraph("Proposed fixes", st["Heading2"]),
         tbl(["ID", "File", "Description", "Applied"], [[f.get("id"), f.get("file"), f.get("description"), "Yes" if f.get("applied") else "No"] for f in d["fixes"]]),
         Paragraph("Recommendations", st["Heading2"])] + [P("- " + str(r), st["BodyText"]) for r in d["recommendations"]]
    shots = [t for t in d["execution"].get("tests", []) if t.get("screenshot")][:4]
    if shots:
        s += [PageBreak(), Paragraph("Execution evidence (screenshots)", st["Heading2"])]
        for t in shots:
            s += [P(f"{t['title']} ({t['browser']})"), Image(io.BytesIO(base64.b64decode(t["screenshot"])), width=16 * cm, height=10 * cm), Spacer(1, 8)]
    doc.build(s)
    return buf.getvalue()


def build_xlsx(d: dict) -> bytes:
    wb = Workbook()
    head = Font(bold=True, color="FFFFFF")
    fill = PatternFill("solid", fgColor="0369A1")

    def sheet(title, headers, rows, first=False):
        ws = wb.active if first else wb.create_sheet()
        ws.title = title
        ws.append(headers)
        for c in ws[1]:
            c.font, c.fill = head, fill
        for r in rows:
            ws.append([redact(str(x)) if x is not None else "" for x in r])
        for col in ws.columns:
            ws.column_dimensions[col[0].column_letter].width = 28

    ex = d["execution"].get("summary", {})
    q = d["quality"]
    sheet("Summary", ["Field", "Value"], [["Project", d["project"]["name"]], ["Repository", d["project"]["repo_url"]],
                                           ["Application URL", d["project"]["app_url"]], ["Run", d["run"]["id"]], ["Status", d["run"]["status"]],
                                           ["Quality score", q.get("score", "")], ["Rating", q.get("rating", "")], ["Summary", d["summary"]],
                                           ["Total tests", ex.get("total", 0)], ["Passed", ex.get("passed", 0)], ["Failed", ex.get("failed", 0)]], True)
    sheet("Coverage", ["Metric", "Value", "Covered", "Total", "Note"], [[v["label"], v["display"], v.get("covered", 0), v.get("total", 0), v.get("note", "")] for v in d["metrics"].values()])
    sheet("Requirements", ["ID", "Title", "Description", "Priority", "Risk", "Acceptance criteria"],
          [[r.get("id"), r.get("title"), r.get("description"), r.get("priority"), r.get("risk"), "; ".join(r.get("acceptance_criteria", []))] for r in d["requirements"]])
    sheet("Scenarios", ["ID", "Title", "Type", "Requirements", "Technique", "Priority"],
          [[x.get("id"), x.get("title"), x.get("type"), ", ".join(x.get("requirement_ids", [])), x.get("technique"), x.get("priority")] for x in d["scenarios"]])
    sheet("Test Cases", ["ID", "Scenario", "Title", "Preconditions", "Steps", "Test data", "Expected", "Automatable"],
          [[c.get("id"), c.get("scenario_id"), c.get("title"), "; ".join(c.get("preconditions", [])), " > ".join(c.get("steps", [])), str(c.get("test_data", "")), c.get("expected_result"), c.get("automatable")] for c in d["test_cases"]])
    sheet("Execution", ["Test", "Test case", "Browser", "Status", "Duration ms", "Error"],
          [[t["title"], t.get("test_case_id", ""), t["browser"], t["status"], t["duration_ms"], t["error"][:1000]] for t in d["execution"].get("tests", [])])
    sheet("Failure Analysis", ["Test", "Browser", "Category", "Confidence", "Root cause", "Evidence"],
          [[a.get("test_title"), a.get("browser"), a.get("category"), a.get("confidence"), a.get("root_cause"), a.get("evidence")] for a in d["analyses"]])
    sheet("Defects & Fixes", ["Kind", "ID/Title", "File/Location", "Description", "Applied"],
          [["Script fix", f.get("id"), f.get("file"), f.get("description"), "Yes" if f.get("applied") else "No"] for f in d["fixes"]] +
          [["App defect", x.get("title"), x.get("suspected_location"), x.get("description"), "Never auto-applied"] for x in d["defects"]])
    buf = io.BytesIO()
    wb.save(buf)
    return buf.getvalue()
