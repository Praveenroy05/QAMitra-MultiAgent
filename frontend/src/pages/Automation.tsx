// Automation: generated Playwright Page Object Model project (file explorer + code), mappings and approvals.
import { useState } from "react";
import { FileCode2, Folder } from "lucide-react";
import { ApprovalPanel } from "@/components/ApprovalPanel";
import { CodeViewer } from "@/components/CodeViewer";
import { NeedsRun, PageHeader, Pill, Section, StepPanel, Waiting } from "@/components/common";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { useProject } from "@/lib/hooks";

// Framework files QA Mitra always adds (browser + environment configuration).
const FRAMEWORK = ["playwright.config.ts", "config/env.ts"];

export default function Automation() {
  const [selected, setSelected] = useState("");
  const project = useProject();
  return (
    <>
      <PageHeader title="Automation" subtitle="Playwright + TypeScript, Page Object Model: pages/ hold locators and actions, tests/ hold specs, fixtures/ hold test data." />
      <NeedsRun waitingFor="Automation is generated after test cases are approved.">
        {(run) => {
          const a = run.outputs.automation;
          const files = a?.files || [];
          const current = files.find((f) => f.path === selected) || files[0];
          const changed = Object.fromEntries((a?.changed || []).map((c) => [c.path, c.action]));
          const folders = [...new Set(files.map((f) => (f.path.includes("/") ? f.path.split("/")[0] : ".")))];
          const unresolved = a?.mappings.filter((m) => m.status === "unresolved") || [];
          return (
            <>
              <StepPanel keys={["automation", "gate_automation", "gate_execution"]} />
              <ApprovalPanel run={run} gateKey="gate_automation" />
              <ApprovalPanel run={run} gateKey="gate_execution" allowChanges={false} />
              {!a ? <Waiting text="The Playwright Automation agent has not produced code yet." /> : (
                <>
                  <Section title={`Test suite · ${files.length} files`} className="mb-6" testId="automation-files"
                    action={<span className="text-xs text-muted-foreground">Base URL: <code>{project.data?.app_url}</code> · framework files: {FRAMEWORK.join(", ")}</span>}>
                    <div className="grid lg:grid-cols-[260px_1fr] gap-4">
                      <div className="rounded-lg border p-2 text-sm max-h-[600px] overflow-auto" data-testid="file-explorer">
                        {folders.map((dir) => (
                          <div key={dir} className="mb-2">
                            <p className="flex items-center gap-1.5 text-xs text-muted-foreground px-1 py-1"><Folder className="size-3.5" />{dir}/</p>
                            {files.filter((f) => (f.path.includes("/") ? f.path.split("/")[0] : ".") === dir).map((f) => (
                              <button key={f.path} onClick={() => setSelected(f.path)} data-testid={`file-${f.path.replace(/[^a-z0-9]/gi, "-")}`}
                                className={`flex w-full items-center gap-1.5 rounded px-2 py-1 text-left font-mono text-xs transition-colors ${current?.path === f.path ? "bg-sky-500/15 text-sky-300" : "hover:bg-white/5"}`}>
                                <FileCode2 className="size-3.5 shrink-0" /><span className="truncate flex-1">{f.path.split("/").pop()}</span>
                                {changed[f.path] && <Pill tone={changed[f.path] === "created" ? "green" : "amber"}>{changed[f.path]}</Pill>}
                              </button>))}
                          </div>))}
                      </div>
                      {current && <CodeViewer code={current.content} path={current.path} />}
                    </div>
                  </Section>
                  <Section title={`Test case → automation mapping (${unresolved.length} unresolved)`} testId="automation-mappings">
                    <p className="text-xs text-muted-foreground mb-3">Unresolved test cases could not be matched to real pages or elements of the live app, so no fake test was written for them.</p>
                    <Table>
                      <TableHeader><TableRow><TableHead>Test case</TableHead><TableHead>Status</TableHead><TableHead>Spec file</TableHead><TableHead>Page</TableHead><TableHead>Reason</TableHead></TableRow></TableHeader>
                      <TableBody>{a.mappings.map((m, i) => (
                        <TableRow key={i} data-testid={`mapping-${m.test_case_id}`}>
                          <TableCell className="font-mono text-sky-300">{m.test_case_id}</TableCell>
                          <TableCell><Pill tone={m.status === "mapped" ? "green" : "amber"}>{m.status}</Pill></TableCell>
                          <TableCell className="font-mono text-xs">{m.spec_file}</TableCell><TableCell className="text-xs">{m.page_url}</TableCell>
                          <TableCell className="text-xs whitespace-normal">{m.reason}</TableCell></TableRow>))}</TableBody>
                    </Table>
                  </Section>
                </>)}
            </>
          );
        }}
      </NeedsRun>
    </>
  );
}
