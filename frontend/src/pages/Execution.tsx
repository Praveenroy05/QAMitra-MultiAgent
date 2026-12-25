// Execution Results: what the Test Execution agent ran, with screenshots, logs and downloadable evidence.
import { useState } from "react";
import { toast } from "sonner";
import { Download } from "lucide-react";
import { apiDownload } from "@/lib/api";
import { errorText } from "@/lib/hooks";
import type { ExecutionOutput, TestResult } from "@/lib/types";
import { NeedsRun, PageHeader, Pill, Section, StepPanel, Waiting } from "@/components/common";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";

const tone = (s: string) => (s === "passed" ? "green" : s === "failed" ? "red" : "slate") as "green" | "red" | "slate";

export function ResultsTable({ runId, data, showBefore = false }: { runId: string; data: ExecutionOutput; showBefore?: boolean }) {
  const [shot, setShot] = useState<TestResult | null>(null);
  const download = (path: string) =>
    apiDownload(`/runs/${runId}/evidence?path=${encodeURIComponent(path)}`, path.split("/").pop() || "evidence")
      .catch((e) => toast.error(errorText(e)));
  return (
    <>
      <div className="flex flex-wrap gap-3 mb-4 text-sm" data-testid="execution-summary">
        <Pill>Total {data.summary.total}</Pill><Pill tone="green">Passed {data.summary.passed}</Pill>
        <Pill tone="red">Failed {data.summary.failed}</Pill><Pill>Skipped {data.summary.skipped}</Pill>
        <Pill tone="sky">Browsers: {data.browsers.join(", ")}</Pill><Pill>{(data.summary.duration_ms / 1000).toFixed(1)}s</Pill>
      </div>
      <Table>
        <TableHeader><TableRow><TableHead>Test</TableHead><TableHead>Browser</TableHead>{showBefore && <TableHead>Before</TableHead>}<TableHead>Status</TableHead><TableHead>Time</TableHead><TableHead>Evidence</TableHead></TableRow></TableHeader>
        <TableBody>{data.tests.map((t, i) => (
          <TableRow key={i} data-testid={`result-row-${i}`}>
            <TableCell className="whitespace-normal max-w-[420px]"><p>{t.title}</p><p className="text-[11px] font-mono text-muted-foreground">{t.file}:{t.line}</p>
              {t.error && <pre className="mt-1 text-[11px] text-red-300 whitespace-pre-wrap font-mono max-h-28 overflow-auto">{t.error.slice(0, 600)}</pre>}</TableCell>
            <TableCell className="capitalize">{t.browser}</TableCell>
            {showBefore && <TableCell><Pill tone={tone(t.before || "")}>{t.before}</Pill></TableCell>}
            <TableCell><Pill tone={tone(t.status)}>{t.status}</Pill></TableCell>
            <TableCell className="text-xs">{t.duration_ms} ms</TableCell>
            <TableCell className="space-x-1 whitespace-nowrap">
              {t.screenshot && <Button size="xs" variant="outline" onClick={() => setShot(t)} data-testid={`view-screenshot-${i}`}>Screenshot</Button>}
              {t.evidence.filter((e) => e.name === "trace" || e.name === "video").map((e) => (
                <Button key={e.path} size="xs" variant="ghost" onClick={() => download(e.path)} data-testid={`download-${e.name}-${i}`}><Download className="size-3" />{e.name}</Button>))}
            </TableCell>
          </TableRow>))}</TableBody>
      </Table>
      {data.errors.length > 0 && <pre className="mt-4 text-xs text-red-300 whitespace-pre-wrap">{data.errors.join("\n")}</pre>}
      <Dialog open={!!shot} onOpenChange={(o) => !o && setShot(null)}>
        <DialogContent className="sm:max-w-4xl">
          <DialogTitle>{shot?.title}</DialogTitle>
          {shot && <img src={`data:image/png;base64,${shot.screenshot}`} alt="Failure screenshot" className="w-full rounded border" data-testid="screenshot-image" />}
        </DialogContent>
      </Dialog>
    </>
  );
}

export default function Execution() {
  return (
    <>
      <PageHeader title="Execution Results" subtitle="Real Playwright runs on the server in an isolated folder. Traces open in trace.playwright.dev." />
      <NeedsRun waitingFor="Tests run after you approve the scripts and the execution.">
        {(run) => {
          const ex = run.outputs.execution;
          return (
            <>
              <StepPanel keys={["execution"]} />
              {!ex ? <Waiting text="No execution results yet." /> : (
                <>
                  <Section title="Test results" className="mb-6" testId="execution-results"><ResultsTable runId={run.id} data={ex} /></Section>
                  <Section title="Execution log"><pre className="text-xs font-mono text-slate-400 whitespace-pre-wrap max-h-80 overflow-auto" data-testid="execution-log">{ex.log}</pre></Section>
                </>)}
            </>
          );
        }}
      </NeedsRun>
    </>
  );
}
