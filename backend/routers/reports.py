"""Download the final report as HTML, PDF or Excel."""

from fastapi import APIRouter, Depends, HTTPException
from fastapi.responses import Response

from lib import reports
from lib.access import get_run
from lib.roles import current_member

router = APIRouter()

TYPES = {"html": "text/html", "pdf": "application/pdf",
         "xlsx": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"}


@router.get("/runs/{run_id}/report/{fmt}")
async def download_report(run_id: str, fmt: str, member: dict = Depends(current_member)):
    if fmt not in TYPES:
        raise HTTPException(status_code=404, detail="Use html, pdf or xlsx")
    run, project = await get_run(run_id, member)
    data = reports.collect(project, run)
    body = {"html": lambda: reports.build_html(data).encode(), "pdf": lambda: reports.build_pdf(data),
            "xlsx": lambda: reports.build_xlsx(data)}[fmt]()
    name = f"qa-mitra-report-{project['name'].replace(' ', '-').lower()}-{run_id[:8]}.{fmt}"
    return Response(content=body, media_type=TYPES[fmt], headers={"Content-Disposition": f'attachment; filename="{name}"'})
