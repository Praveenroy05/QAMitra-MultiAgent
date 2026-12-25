// Test Planning: the test plan from Agent 3, plus the human approval of requirements & plan.
import { ApprovalPanel } from "@/components/ApprovalPanel";
import { ListBlock, NeedsRun, PageHeader, Pill, Section, StepPanel, Waiting } from "@/components/common";

export default function Planning() {
  return (
    <>
      <PageHeader title="Test Planning" subtitle="Strategy, scope and techniques. Review it together with the requirements, then approve." />
      <NeedsRun waitingFor="The Test Planning agent runs after requirements are analysed.">
        {(run) => {
          const p = run.outputs.planning;
          return (
            <>
              <StepPanel keys={["planning", "gate_plan"]} />
              <ApprovalPanel run={run} gateKey="gate_plan" />
              {!p ? <Waiting text="The test plan will appear here when the agent finishes." /> : (
                <div className="grid lg:grid-cols-2 gap-6">
                  <Section title="Objective & scope" testId="plan-scope">
                    <p className="text-sm text-slate-300 mb-4">{p.objective}</p>
                    <h3 className="text-sm font-semibold mb-1">In scope</h3><ListBlock items={p.scope_in} />
                    <h3 className="text-sm font-semibold mt-4 mb-1">Out of scope</h3><ListBlock items={p.scope_out} />
                  </Section>
                  <Section title="Test types" testId="plan-test-types">
                    <div className="space-y-3">{p.test_types?.map((t, i) => (
                      <div key={i}><Pill tone="sky">{t.type}</Pill><p className="text-sm mt-1">{t.approach}</p>
                        {t.requirement_ids?.length ? <p className="text-xs text-muted-foreground">{t.requirement_ids.join(", ")}</p> : null}</div>))}</div>
                  </Section>
                  <Section title="Design techniques" testId="plan-techniques">
                    <div className="space-y-2">{p.techniques?.map((t, i) => <p key={i} className="text-sm"><b className="text-emerald-300">{t.technique}</b> – {t.where}</p>)}</div>
                  </Section>
                  <Section title="Entry / exit criteria & environments">
                    <h3 className="text-sm font-semibold mb-1">Entry</h3><ListBlock items={p.entry_criteria} />
                    <h3 className="text-sm font-semibold mt-3 mb-1">Exit</h3><ListBlock items={p.exit_criteria} />
                    <h3 className="text-sm font-semibold mt-3 mb-1">Environments</h3><ListBlock items={p.environments} />
                  </Section>
                  <Section title="Risks" className="lg:col-span-2">
                    <div className="grid md:grid-cols-2 gap-3">{p.risks?.map((r, i) => (
                      <div key={i} className="rounded-lg border p-3 text-sm"><p className="text-amber-300">{r.risk}</p><p className="text-muted-foreground text-xs mt-1">Mitigation: {r.mitigation}</p></div>))}</div>
                  </Section>
                </div>
              )}
            </>
          );
        }}
      </NeedsRun>
    </>
  );
}
