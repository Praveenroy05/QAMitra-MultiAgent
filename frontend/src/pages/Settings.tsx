// Settings: AI model + connection test, system status, project sharing, users & roles (admin).
import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { CheckCircle2, XCircle } from "lucide-react";
import { apiDelete, apiGet, apiPatch, apiPost, apiPut } from "@/lib/api";
import { errorText, useMe, useProject, useSystem } from "@/lib/hooks";
import type { Project, SystemStatus, UserRow } from "@/lib/types";
import { useProjectId, useSetProjectId } from "@/components/ProjectContext";
import { PageHeader, Section } from "@/components/common";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

const MODELS = ["gpt-4.1", "gpt-4.1-mini", "gpt-4o", "gpt-5", "gpt-5-mini", "gpt-5.1"];
const ROLE_LABEL: Record<string, string> = { admin: "Admin", qa_engineer: "QA Engineer", viewer: "Viewer" };

const Ok = ({ ok, label, testId }: { ok: boolean; label: string; testId: string }) => (
  <p className="flex items-center gap-2 text-sm" data-testid={testId}>
    {ok ? <CheckCircle2 className="size-4 text-emerald-400" /> : <XCircle className="size-4 text-red-400" />}{label}
  </p>
);

function Users() {
  const qc = useQueryClient();
  const users = useQuery({ queryKey: ["users"], queryFn: () => apiGet<{ roles: string[]; users: UserRow[] }>("/users") });
  const setRole = useMutation({
    mutationFn: ({ id, role }: { id: string; role: string }) => apiPatch(`/users/${id}/role`, { role }),
    onSuccess: () => { toast.success("Role updated"); qc.invalidateQueries({ queryKey: ["users"] }); },
    onError: (e) => toast.error(errorText(e)),
  });
  return (
    <Section title="Users & roles" testId="users-section">
      <p className="text-xs text-muted-foreground mb-3">Admin: everything · QA Engineer: create projects, run and approve · Viewer: read-only access to shared projects.</p>
      <div className="space-y-2">{users.data?.users.map((u) => (
        <div key={u.user_id} className="flex items-center justify-between gap-3 rounded-lg border p-2.5" data-testid={`user-row-${u.user_id}`}>
          <span className="text-sm truncate">{u.email || u.name || u.user_id}</span>
          <Select value={u.role} onValueChange={(role: string) => setRole.mutate({ id: u.user_id, role })}>
            <SelectTrigger size="sm" className="w-40" data-testid={`user-role-select-${u.user_id}`}><SelectValue>{(v) => ROLE_LABEL[v as string]}</SelectValue></SelectTrigger>
            <SelectContent>{users.data.roles.map((r) => <SelectItem key={r} value={r}>{ROLE_LABEL[r]}</SelectItem>)}</SelectContent>
          </Select>
        </div>))}</div>
    </Section>
  );
}

function Sharing({ project }: { project: Project }) {
  const qc = useQueryClient();
  const setProjectId = useSetProjectId();
  const [emails, setEmails] = useState("");
  useEffect(() => setEmails(project.member_emails.join(", ")), [project]);
  const save = useMutation({
    mutationFn: () => apiPut<Project>(`/projects/${project.id}`, { member_emails: emails.split(",").map((e) => e.trim()).filter(Boolean) }),
    onSuccess: () => { toast.success("Project access updated"); qc.invalidateQueries({ queryKey: ["project", project.id] }); },
    onError: (e) => toast.error(errorText(e)),
  });
  const remove = useMutation({
    mutationFn: () => apiDelete(`/projects/${project.id}`),
    onSuccess: () => { toast.success("Project deleted"); setProjectId(""); qc.invalidateQueries({ queryKey: ["projects"] }); },
    onError: (e) => toast.error(errorText(e)),
  });
  return (
    <Section title={`Project access · ${project.name}`} testId="project-access-section">
      <Label className="mb-1.5">Team members (emails, comma separated) who can see this project</Label>
      <Input value={emails} onChange={(e) => setEmails(e.target.value)} placeholder="anita@company.com, raj@company.com" data-testid="member-emails-input" />
      <div className="flex gap-2 mt-3">
        <Button onClick={() => save.mutate()} disabled={save.isPending} data-testid="save-members-btn">Save access</Button>
        <Button variant="destructive" onClick={() => confirm(`Delete project "${project.name}"?`) && remove.mutate()} data-testid="delete-project-btn">Delete project</Button>
      </div>
    </Section>
  );
}

export default function SettingsPage() {
  const me = useMe();
  const sys = useSystem();
  const project = useProject();
  const projectId = useProjectId();
  const qc = useQueryClient();
  const [model, setModel] = useState("");
  useEffect(() => setModel(sys.data?.openai_model || ""), [sys.data?.openai_model]);
  const isAdmin = me.data?.role === "admin";
  const saveModel = useMutation({
    mutationFn: () => apiPut<SystemStatus>("/settings", { openai_model: model }),
    onSuccess: (d) => { qc.setQueryData(["system"], d); toast.success("Model saved"); },
    onError: (e) => toast.error(errorText(e)),
  });
  const testAi = useMutation({
    mutationFn: () => apiPost<{ ok: boolean; message: string; model: string }>("/settings/test-ai"),
    onSuccess: (d) => toast.success(`OpenAI works (${d.model}): ${d.message}`),
    onError: (e) => toast.error(errorText(e)),
  });
  const s = sys.data;
  return (
    <>
      <PageHeader title="Settings" subtitle="Simple setup: AI model, connections and who can access what." />
      <div className="grid lg:grid-cols-2 gap-6">
        <Section title="System status" testId="system-status">
          {s ? (<div className="space-y-2">
            <Ok ok={s.ai_configured} label={s.ai_configured ? "OpenAI API key configured (stored as a server secret)" : "OpenAI API key missing - agents cannot run"} testId="status-ai" />
            <Ok ok={s.github_api} label={s.github_api ? "GitHub API reachable" : "GitHub API not reachable"} testId="status-github" />
            {Object.entries(s.browsers).map(([b, ok]) => (
              <Ok key={b} ok={ok} label={b === "runner" ? `Playwright test runner ${ok ? "installed" : "missing"}` : `${b} ${ok ? "installed" : "not installed on this server"}`} testId={`status-browser-${b}`} />))}
          </div>) : <p className="text-sm text-muted-foreground">Loading…</p>}
        </Section>
        <Section title="AI model (OpenAI)" testId="ai-settings">
          <Label className="mb-1.5">Model used by all agents</Label>
          <div className="flex gap-2">
            <Select value={model} onValueChange={(v: string) => setModel(v)} disabled={!isAdmin}>
              <SelectTrigger className="w-full" data-testid="model-select"><SelectValue>{(v) => (v as string) || "Choose"}</SelectValue></SelectTrigger>
              <SelectContent>{[...new Set([model, ...MODELS])].filter(Boolean).map((m) => <SelectItem key={m} value={m}>{m}</SelectItem>)}</SelectContent>
            </Select>
            {isAdmin && <Button onClick={() => saveModel.mutate()} disabled={saveModel.isPending} data-testid="save-model-btn">Save</Button>}
          </div>
          <Button variant="outline" className="mt-3" onClick={() => testAi.mutate()} disabled={testAi.isPending || me.data?.role === "viewer"} data-testid="test-ai-btn">
            {testAi.isPending ? "Testing…" : "Test AI connection"}
          </Button>
          <p className="text-xs text-muted-foreground mt-3">The API key is kept in the server environment and is never shown in the app, logs or reports.</p>
        </Section>
        {projectId && project.data && me.data?.role !== "viewer" && <Sharing project={project.data} />}
        {isAdmin && <Users />}
      </div>
    </>
  );
}
