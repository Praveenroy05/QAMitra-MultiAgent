// Reports: final assessment, coverage metrics, downloads (HTML / PDF / Excel) and the audit history.
import { useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import { format } from "date-fns";
import { FileDown, FileSpreadsheet, FileText } from "lucide-react";
import { apiDownload, apiGet } from "@/lib/api";
import { errorText } from "@/lib/hooks";
import type { AgentLog, AuditEntry, Run } from "@/lib/types";
import { useProjectId } from "@/components/ProjectContext";
import { ListBlock, NeedsRun, PageHeader, Section, StepPanel } from "@/components/common";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { MetricGrid } from "./TestCases";
import { compute } from "@/lib/metrics";

function Body({ run }: { run: Run }) {
  const projectId = useProjectId();
  const audit = useQuery({ queryKey: ["audit", projectId], queryFn: () => apiGet<AuditEntry[]>(`/projects/${projectId}/audit`) });
  const logs = useQuery({ queryKey: ["logs", run.id, run.status], queryFn: () => apiGet<AgentLog[]>(`/runs/${run.id}/agent-logs`) });
  const rep = run.outputs.reporting;
  const metrics = rep?.metrics || run.outputs.coverage?.metrics;
  const dl = (fmt: string) => apiDownload(`/runs/${run.id}/report/${fmt}`, `qa-mitra-report-${run.id.slice(0, 8)}.${fmt}`)
    .then(() => toast.success(`${fmt.toUpperCase()} report downloaded`)).catch((e) => toast.error(errorText(e)));
  const tokens = compute(logs.data || []);

  return (
    <>
      <StepPanel keys={["reporting"]} />
      <Section title="Download report" className="mb-6" testId="report-downloads"
        action={!rep && <span className="text-xs text-amber-300">Reporting agent has not finished - downloads contain the data collected so far.</span>}>
        <div className="flex flex-wrap gap-2">
          <Button onClick={() => dl("html")} data-testid="export-html-report-btn"><FileText className="size-4" /> HTML</Button>
          <Button onClick={() => dl("pdf")} variant="outline" data-testid="export-pdf-report-btn"><FileDown className="size-4" /> PDF</Button>
          <Button onClick={() => dl("xlsx")} variant="outline" data-testid="export-excel-report-btn"><FileSpreadsheet className="size-4" /> Excel</Button>
        </div>
      </Section>
      {rep && (
        <div className="grid lg:grid-cols-3 gap-6 mb-6">
          <Section title="Quality assessment" testId="quality-assessment">
            <p className="text-5xl font-heading font-semibold text-sky-300">{rep.quality_assessment?.score ?? "–"}<span className="text-lg text-muted-foreground">/100</span></p>
            <p className="mt-1 font-medium">{rep.quality_assessment?.rating}</p>
            <p className="text-sm text-muted-foreground mt-2">{rep.quality_assessment?.rationale}</p>
          </Section>
          <Section title="Executive summary" className="lg:col-span-2" testId="executive-summary">
            <p className="text-sm text-slate-300">{rep.executive_summary}</p>
            <h3 className="text-sm font-semibold mt-4 mb-1">Recommendations</h3><ListBlock items={rep.recommendations} />
            <h3 className="text-sm font-semibold mt-4 mb-1">Key risks</h3><ListBlock items={rep.key_risks} />
          </Section>
        </div>
      )}
      {metrics && <Section title="Coverage & quality metrics" className="mb-6"><MetricGrid metrics={metrics} />
        <p className="text-xs text-muted-foreground mt-3">“Not measured” means the data was not collected - QA Mitra never estimates coverage it has not measured.</p></Section>}
      <div className="grid lg:grid-cols-2 gap-6">
        <Section title="Audit history (approvals & changes)" testId="audit-history">
          <ul className="space-y-2 max-h-[420px] overflow-auto text-sm">
            {(audit.data || []).map((a) => (
              <li key={a.id} className="border-b border-white/5 pb-2"><span className="text-xs text-muted-foreground">{format(new Date(a.at), "MMM d, HH:mm:ss")}</span>
                <p><b>{a.actor}</b> · {a.action}</p>{a.detail && <p className="text-xs text-muted-foreground">{a.detail}</p>}</li>))}
          </ul>
        </Section>
        <Section title={`Agent observability · ${tokens.calls} AI calls · ${tokens.tokens.toLocaleString()} tokens`} testId="agent-logs">
          <Table>
            <TableHeader><TableRow><TableHead>Agent</TableHead><TableHead>Model</TableHead><TableHead>Tokens in/out</TableHead><TableHead>Time</TableHead></TableRow></TableHeader>
            <TableBody>{(logs.data || []).map((l, i) => (
              <TableRow key={i}><TableCell>{l.agent}</TableCell><TableCell className="font-mono text-xs">{l.model}</TableCell>
                <TableCell className="text-xs">{l.prompt_tokens} / {l.completion_tokens}</TableCell><TableCell className="text-xs">{(l.duration_ms / 1000).toFixed(1)}s</TableCell></TableRow>))}</TableBody>
          </Table>
        </Section>
      </div>
    </>
  );
}

export default function Reports() {
  return (
    <>
      <PageHeader title="Reports" subtitle="Everything in one enterprise QA report: requirements, plan, cases, results, evidence, defects, fixes and coverage." />
      <NeedsRun waitingFor="Reports are built from a workflow run.">{(run) => <Body run={run} />}</NeedsRun>
    </>
  );
}
