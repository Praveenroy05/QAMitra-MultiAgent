// AI Analysis & Auto Fix: root causes (Agent 9), proposed fixes with diff (Agent 10), approval, validation (Agent 11).
import { useEffect, useState } from "react";
import { ShieldAlert } from "lucide-react";
import { ApprovalPanel } from "@/components/ApprovalPanel";
import { DiffViewer } from "@/components/CodeViewer";
import { NeedsRun, PageHeader, Pill, Section, StepPanel, Waiting, levelTone } from "@/components/common";
import { Checkbox } from "@/components/ui/checkbox";
import { ResultsTable } from "./Execution";
import type { Run } from "@/lib/types";

const CATEGORY: Record<string, string> = {
  application_defect: "Application defect", incorrect_test_script: "Incorrect test script", locator_change: "Locator change",
  test_data: "Test data", environment: "Environment issue", timing: "Timing / synchronization",
};

function Body({ run }: { run: Run }) {
  const fa = run.outputs.failure_analysis;
  const fx = run.outputs.autofix;
  const val = run.outputs.validation;
  const [picked, setPicked] = useState<string[]>([]);
  useEffect(() => setPicked((fx?.fixes || []).map((f) => f.id)), [fx?.fixes?.length]);
  const gateWaiting = run.steps.find((s) => s.key === "gate_fixes")?.status === "waiting_for_approval";

  return (
    <>
      <StepPanel keys={["failure_analysis", "autofix", "gate_fixes", "validation"]} />
      {!fa ? <Waiting text="Failure analysis starts after test execution." /> : fa.skipped ? (
        <Section title="Failure analysis" testId="no-failures"><p className="text-sm text-emerald-300">All tests passed - no failures to analyse.</p></Section>
      ) : (
        <>
          <Section title="Root-cause analysis" className="mb-6" testId="failure-analyses">
            <div className="grid md:grid-cols-2 gap-3">{fa.analyses?.map((a, i) => (
              <div key={i} className="rounded-lg border p-3" data-testid={`analysis-${i}`}>
                <div className="flex flex-wrap items-center gap-2"><Pill tone={a.category === "application_defect" ? "red" : "amber"}>{CATEGORY[a.category] || a.category}</Pill>
                  <span className="text-xs text-muted-foreground">confidence {a.confidence}%</span></div>
                <p className="font-medium text-sm mt-2">{a.test_title} <span className="text-xs text-muted-foreground capitalize">({a.browser})</span></p>
                <p className="text-sm text-slate-300 mt-1">{a.root_cause}</p>
                <p className="text-xs text-muted-foreground mt-1">Evidence: {a.evidence}</p>
              </div>))}</div>
          </Section>
          {fx && (
            <>
              <ApprovalPanel run={run} gateKey="gate_fixes" fixIds={picked} />
              <Section title={`Proposed script fixes (${fx.fixes?.length ?? 0})`} className="mb-6" testId="proposed-fixes">
                <p className="text-xs text-muted-foreground mb-3">Nothing is applied until you approve. Only automation files can be changed - application code is never modified.</p>
                <div className="space-y-4">{fx.fixes?.map((f) => (
                  <div key={f.id} className="rounded-lg border p-3" data-testid={`fix-${f.id}`}>
                    <div className="flex flex-wrap items-center gap-3 mb-2">
                      {gateWaiting && <Checkbox checked={picked.includes(f.id)} data-testid={`fix-select-${f.id}`}
                        onCheckedChange={(v) => setPicked((c) => (v ? [...c, f.id] : c.filter((x) => x !== f.id)))} />}
                      <code className="text-sky-300 text-xs">{f.id}</code><span className="font-mono text-xs">{f.file}</span>
                      {f.applied && <Pill tone="green">applied</Pill>}
                    </div>
                    <p className="text-sm mb-2">{f.description}</p>
                    <DiffViewer diff={f.diff} />
                  </div>))}</div>
              </Section>
              <Section title="Possible application defects (report only)" className="mb-6" testId="app-defects">
                {fx.app_defects?.length ? fx.app_defects.map((d, i) => (
                  <div key={i} className="rounded-lg border border-red-500/30 p-3 mb-2 text-sm">
                    <p className="flex items-center gap-2 font-medium"><ShieldAlert className="size-4 text-red-400" />{d.title} <Pill tone={levelTone(d.severity)}>{d.severity}</Pill></p>
                    <p className="text-slate-300 mt-1">{d.description}</p>
                    <p className="text-xs text-muted-foreground mt-1">Where: {d.suspected_location} · Suggested change: {d.suggested_change}</p>
                  </div>)) : <p className="text-sm text-muted-foreground">No application defects suspected.</p>}
              </Section>
            </>
          )}
          {val && !val.skipped && (
            <Section title={`Validation re-run · ${val.fixed_count ?? 0} fixed, ${val.still_failing ?? 0} still failing`} testId="validation-results">
              <ResultsTable runId={run.id} data={val} showBefore />
            </Section>
          )}
        </>
      )}
    </>
  );
}

export default function Analysis() {
  return (
    <>
      <PageHeader title="AI Analysis & Auto Fix" subtitle="Why tests failed, what to change, and proof that the change works." />
      <NeedsRun waitingFor="Analysis appears after tests are executed.">{(run) => <Body run={run} />}</NeedsRun>
    </>
  );
}
