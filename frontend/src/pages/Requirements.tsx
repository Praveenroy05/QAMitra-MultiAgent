// Requirements: write or paste requirements; see how the Requirement Analysis agent understood them.
import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { apiGet, apiPut } from "@/lib/api";
import { errorText, useLatestRun, useMe, useProject } from "@/lib/hooks";
import type { Project, Sample } from "@/lib/types";
import { useProjectId } from "@/components/ProjectContext";
import { ListBlock, NoProject, PageHeader, Pill, Section, StartRunButton, StepPanel, levelTone } from "@/components/common";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";

export default function Requirements() {
  const projectId = useProjectId();
  const project = useProject();
  const me = useMe();
  const qc = useQueryClient();
  const { data: run } = useLatestRun();
  const [text, setText] = useState("");
  useEffect(() => setText(project.data?.requirements_text || ""), [project.data?.id, project.data?.requirements_text]);
  const samples = useQuery({ queryKey: ["samples"], queryFn: () => apiGet<Sample[]>("/samples") });
  const save = useMutation({
    mutationFn: () => apiPut<Project>(`/projects/${projectId}`, { requirements_text: text }),
    onSuccess: () => { toast.success("Requirements saved"); qc.invalidateQueries({ queryKey: ["project", projectId] }); },
    onError: (e) => toast.error(errorText(e)),
  });
  if (!projectId) return (<><PageHeader title="Requirements" /><NoProject /></>);
  const r = run?.outputs.requirements;
  const viewer = me.data?.role === "viewer";

  return (
    <>
      <PageHeader title="Requirements" subtitle="User stories, acceptance criteria and business rules. Plain text is fine - the agent structures it.">
        <StartRunButton />
      </PageHeader>
      <Section title="Requirements & documentation" className="mb-6" testId="requirements-editor"
        action={!viewer && (
          <div className="flex gap-2">{(samples.data || []).map((s) => (
            <Button key={s.key} size="sm" variant="ghost" onClick={() => setText(s.requirements_text)} data-testid={`load-sample-req-${s.key}-btn`}>Sample: {s.name}</Button>))}
          </div>)}>
        <Textarea value={text} onChange={(e) => setText(e.target.value)} readOnly={viewer} className="min-h-72 font-mono text-[13px]"
          placeholder={"1. Login\n- A user can log in with a valid email and password…"} data-testid="requirements-textarea" />
        {!viewer && <Button className="mt-3" onClick={() => save.mutate()} disabled={save.isPending} data-testid="save-requirements-btn">Save requirements</Button>}
      </Section>
      <StepPanel keys={["requirements"]} />
      {r && (
        <div className="grid xl:grid-cols-3 gap-6">
          <Section title={`Analysed requirements (${r.requirements?.length ?? 0})`} className="xl:col-span-2" testId="analysed-requirements">
            <div className="space-y-3">
              {r.requirements?.map((q) => (
                <div key={q.id} className="rounded-lg border p-3" data-testid={`requirement-${q.id}`}>
                  <div className="flex flex-wrap items-center gap-2">
                    <code className="text-sky-300 text-xs">{q.id}</code><span className="font-medium">{q.title}</span>
                    <Pill tone={levelTone(q.priority)}>priority {q.priority}</Pill><Pill tone={levelTone(q.risk)}>risk {q.risk}</Pill>
                  </div>
                  <p className="text-sm text-muted-foreground mt-1">{q.description}</p>
                  <div className="mt-2"><ListBlock items={q.acceptance_criteria} /></div>
                </div>))}
            </div>
          </Section>
          <div className="space-y-6">
            <Section title="Missing or unclear" testId="requirement-gaps">
              <ul className="space-y-3 text-sm">
                {r.gaps?.map((g, i) => <li key={i}><p className="text-amber-300">{g.issue}</p><p className="text-muted-foreground text-xs mt-0.5">Suggestion: {g.suggestion}</p></li>)}
              </ul>
            </Section>
            <Section title="Assumptions"><ListBlock items={r.assumptions} /></Section>
          </div>
        </div>
      )}
    </>
  );
}
