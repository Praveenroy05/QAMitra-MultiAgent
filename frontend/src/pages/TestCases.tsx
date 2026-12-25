// Test Cases: scenarios (Agent 4), detailed test cases (Agent 5), coverage gaps (Agent 6) and approval.
import { Fragment, useState } from "react";
import { ApprovalPanel } from "@/components/ApprovalPanel";
import { ListBlock, NeedsRun, PageHeader, Pill, Section, StepPanel, Waiting, levelTone } from "@/components/common";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import type { Metric, TestCase } from "@/lib/types";

export function MetricGrid({ metrics }: { metrics?: Record<string, Metric> }) {
  if (!metrics) return null;
  return (
    <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-5 gap-3" data-testid="coverage-metrics">
      {Object.entries(metrics).map(([k, m]) => (
        <div key={k} className="rounded-lg border p-3 bg-[#161F33]/60" data-testid={`metric-${k}`}>
          <p className="text-xs text-muted-foreground">{m.label}</p>
          <p className={`text-xl font-semibold font-heading mt-1 ${m.measured ? "text-sky-300" : "text-slate-500"}`}>{m.display}</p>
          {m.measured && m.value !== null && <div className="h-1 rounded bg-white/5 mt-2"><div className="h-1 rounded bg-sky-400" style={{ width: `${m.value}%` }} /></div>}
          <p className="text-[11px] text-muted-foreground mt-1.5">{m.measured && m.total ? `${m.covered}/${m.total} · ` : ""}{m.note}</p>
        </div>))}
    </div>
  );
}

function CaseDetail({ c }: { c: TestCase }) {
  return (
    <div className="grid md:grid-cols-3 gap-4 text-sm p-3 bg-black/20 rounded-lg">
      <div><p className="text-xs uppercase text-muted-foreground mb-1">Preconditions</p><ListBlock items={c.preconditions} /></div>
      <div><p className="text-xs uppercase text-muted-foreground mb-1">Steps</p>
        <ol className="list-decimal pl-4 space-y-1">{c.steps?.map((s, i) => <li key={i}>{s}</li>)}</ol></div>
      <div><p className="text-xs uppercase text-muted-foreground mb-1">Test data</p>
        <pre className="text-xs font-mono whitespace-pre-wrap text-slate-300">{JSON.stringify(c.test_data, null, 2)}</pre>
        <p className="text-xs uppercase text-muted-foreground mt-3 mb-1">Expected result</p><p>{c.expected_result}</p></div>
    </div>
  );
}

export default function TestCases() {
  const [open, setOpen] = useState("");
  return (
    <>
      <PageHeader title="Test Cases" subtitle="Scenarios and detailed test cases with coverage gaps. Approve them before automation is generated." />
      <NeedsRun waitingFor="Scenarios and test cases are generated after the test plan is approved.">
        {(run) => {
          const sc = run.outputs.scenarios?.scenarios;
          const tc = run.outputs.testcases?.test_cases;
          const cov = run.outputs.coverage;
          return (
            <>
              <StepPanel keys={["scenarios", "testcases", "coverage", "gate_testcases"]} />
              <ApprovalPanel run={run} gateKey="gate_testcases" />
              {!sc ? <Waiting text="Waiting for the Test Scenario agent." /> : (
                <Tabs defaultValue="cases">
                  <TabsList>
                    <TabsTrigger value="cases" data-testid="tab-test-cases">Test cases ({tc?.length ?? 0})</TabsTrigger>
                    <TabsTrigger value="scenarios" data-testid="tab-scenarios">Scenarios ({sc.length})</TabsTrigger>
                    <TabsTrigger value="coverage" data-testid="tab-coverage">Coverage gaps</TabsTrigger>
                  </TabsList>
                  <TabsContent value="cases" className="mt-4">
                    <Section title="Detailed test cases" testId="test-cases-table">
                      {!tc ? <Waiting text="Waiting for the Test Case agent." /> : (
                        <Table>
                          <TableHeader><TableRow><TableHead>ID</TableHead><TableHead>Title</TableHead><TableHead>Type</TableHead><TableHead>Priority</TableHead><TableHead>Requirements</TableHead><TableHead>Automatable</TableHead></TableRow></TableHeader>
                          <TableBody>{tc.map((c) => (<Fragment key={c.id}>
                            <TableRow className="cursor-pointer" onClick={() => setOpen(open === c.id ? "" : c.id)} data-testid={`test-case-row-${c.id}`}>
                              <TableCell className="font-mono text-sky-300">{c.id}</TableCell><TableCell className="whitespace-normal">{c.title}</TableCell>
                              <TableCell><Pill>{c.type}</Pill></TableCell><TableCell><Pill tone={levelTone(c.priority)}>{c.priority}</Pill></TableCell>
                              <TableCell className="text-xs">{c.requirement_ids?.join(", ")}</TableCell>
                              <TableCell>{c.automatable ? <Pill tone="green">yes</Pill> : <Pill>manual</Pill>}</TableCell>
                            </TableRow>
                            {open === c.id && <TableRow><TableCell colSpan={6} className="whitespace-normal"><CaseDetail c={c} /></TableCell></TableRow>}
                          </Fragment>))}</TableBody>
                        </Table>)}
                    </Section>
                  </TabsContent>
                  <TabsContent value="scenarios" className="mt-4">
                    <Section title="Test scenarios" testId="scenarios-table">
                      <Table>
                        <TableHeader><TableRow><TableHead>ID</TableHead><TableHead>Scenario</TableHead><TableHead>Type</TableHead><TableHead>Technique</TableHead><TableHead>Requirements</TableHead></TableRow></TableHeader>
                        <TableBody>{sc.map((s) => (
                          <TableRow key={s.id}><TableCell className="font-mono text-sky-300">{s.id}</TableCell><TableCell className="whitespace-normal">{s.title}</TableCell>
                            <TableCell><Pill tone="sky">{s.type}</Pill></TableCell><TableCell className="text-xs">{s.technique}</TableCell><TableCell className="text-xs">{s.requirement_ids?.join(", ")}</TableCell></TableRow>))}</TableBody>
                      </Table>
                    </Section>
                  </TabsContent>
                  <TabsContent value="coverage" className="mt-4 space-y-6">
                    {!cov ? <Waiting text="Waiting for the Coverage Analysis agent." /> : (<>
                      <MetricGrid metrics={cov.metrics} />
                      <div className="grid lg:grid-cols-2 gap-6">
                        <Section title="Missing scenarios" testId="missing-scenarios">
                          <ul className="space-y-2 text-sm">{cov.missing_scenarios?.map((m, i) => <li key={i}><code className="text-sky-300 text-xs">{m.requirement_id}</code> {m.description} <span className="text-xs text-muted-foreground">({m.technique})</span></li>)}</ul>
                        </Section>
                        <Section title="Missing combinations"><ListBlock items={cov.missing_combinations} /></Section>
                        <Section title="Untested functionality"><ListBlock items={cov.untested_functionalities} /></Section>
                        <Section title="Risk notes"><ListBlock items={cov.risk_notes} /></Section>
                      </div>
                    </>)}
                  </TabsContent>
                </Tabs>)}
            </>
          );
        }}
      </NeedsRun>
    </>
  );
}
