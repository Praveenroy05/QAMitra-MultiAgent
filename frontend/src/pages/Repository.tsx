// Connect Repository: create/edit the project (repo, branch, token, app URL) and explore the repository.
import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { FileCode2, GitCommit, GitPullRequest, Lock, Plus, Sparkles } from "lucide-react";
import { apiGet, apiPost, apiPut } from "@/lib/api";
import { errorText, useLatestRun, useMe, useProject } from "@/lib/hooks";
import type { ChangedFile, Project, ProjectIn, RepoInfo, RepoOverview, Sample } from "@/lib/types";
import { useProjectId, useSetProjectId } from "@/components/ProjectContext";
import { ListBlock, PageHeader, Pill, Section, StepPanel } from "@/components/common";
import { CodeViewer, DiffViewer } from "@/components/CodeViewer";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";

const EMPTY = { name: "", repo_url: "", branch: "", app_url: "", github_token: "" };

function ProjectForm({ project, onSaved }: { project?: Project; onSaved: (p: Project) => void }) {
  const [form, setForm] = useState(EMPTY);
  const [branches, setBranches] = useState<string[]>([]);
  const [info, setInfo] = useState<RepoInfo | null>(null);
  useEffect(() => {
    setForm(project ? { name: project.name, repo_url: project.repo_url, branch: project.branch, app_url: project.app_url, github_token: "" } : EMPTY);
    setBranches(project?.branch ? [project.branch] : []);
    setInfo(null);
  }, [project]);
  const set = (k: keyof typeof EMPTY) => (e: React.ChangeEvent<HTMLInputElement>) => setForm({ ...form, [k]: e.target.value });

  const check = useMutation({
    mutationFn: () => apiPost<{ info: RepoInfo; branches: string[] }>("/github/check",
      { repo_url: form.repo_url, github_token: form.github_token || null, project_id: project?.id }),
    onSuccess: (d) => {
      setInfo(d.info);
      setBranches(d.branches);
      if (!form.branch) setForm((f) => ({ ...f, branch: d.info.default_branch }));
      toast.success(`Connected to ${d.info.full_name}`);
    },
    onError: (e) => toast.error(errorText(e)),
  });
  const save = useMutation({
    mutationFn: () => {
      const body: ProjectIn = { ...form, github_token: form.github_token || null };
      return project ? apiPut<Project>(`/projects/${project.id}`, body) : apiPost<Project>("/projects", body);
    },
    onSuccess: (p) => { toast.success("Project saved"); onSaved(p); },
    onError: (e) => toast.error(errorText(e)),
  });

  return (
    <form className="grid md:grid-cols-2 gap-4" onSubmit={(e) => { e.preventDefault(); save.mutate(); }} data-testid="project-form">
      <div className="space-y-1.5"><Label>Project name</Label>
        <Input value={form.name} onChange={set("name")} placeholder="My web shop" required data-testid="project-name-input" /></div>
      <div className="space-y-1.5"><Label>Application URL (the app the tests will open)</Label>
        <Input value={form.app_url} onChange={set("app_url")} placeholder="https://staging.myapp.com" type="url" data-testid="app-url-input" /></div>
      <div className="space-y-1.5 md:col-span-2"><Label>GitHub repository URL</Label>
        <div className="flex gap-2">
          <Input value={form.repo_url} onChange={set("repo_url")} placeholder="https://github.com/owner/repo" data-testid="repo-url-input" />
          <Button type="button" variant="outline" onClick={() => check.mutate()} disabled={!form.repo_url || check.isPending} data-testid="check-repo-btn">
            {check.isPending ? "Checking…" : "Check & load branches"}
          </Button>
        </div>
        {info && <p className="text-xs text-emerald-300" data-testid="repo-check-result">{info.full_name} · {info.private ? "private" : "public"} · {info.language} · default branch {info.default_branch}</p>}
      </div>
      <div className="space-y-1.5"><Label>Branch</Label>
        <Select value={form.branch} onValueChange={(v: string) => setForm({ ...form, branch: v })}>
          <SelectTrigger className="w-full" data-testid="branch-select"><SelectValue>{(v) => (v as string) || "Default branch"}</SelectValue></SelectTrigger>
          <SelectContent>{branches.map((b) => <SelectItem key={b} value={b}>{b}</SelectItem>)}</SelectContent>
        </Select>
      </div>
      <div className="space-y-1.5"><Label className="flex items-center gap-1.5"><Lock className="size-3.5" /> Access token (private repos only)</Label>
        <Input value={form.github_token} onChange={set("github_token")} type="password" autoComplete="off"
          placeholder={project?.has_token ? "Token saved - type to replace" : "ghp_… (stored encrypted, never shown again)"} data-testid="github-token-input" /></div>
      <div className="md:col-span-2"><Button type="submit" disabled={save.isPending} data-testid="save-project-btn">{project ? "Save changes" : "Create project"}</Button></div>
    </form>
  );
}

function RepoExplorer({ projectId }: { projectId: string }) {
  const ov = useQuery({ queryKey: ["repo", projectId], queryFn: () => apiGet<RepoOverview>(`/projects/${projectId}/github/overview`), retry: false });
  const [sel, setSel] = useState<{ kind: "commit" | "pr"; ref: string } | null>(null);
  const [file, setFile] = useState("");
  const changes = useQuery({ queryKey: ["changes", projectId, sel], enabled: !!sel,
    queryFn: () => apiGet<{ files: ChangedFile[] }>(`/projects/${projectId}/github/changes?kind=${sel!.kind}&ref=${sel!.ref}`) });
  const content = useQuery({ queryKey: ["file", projectId, file], enabled: !!file,
    queryFn: () => apiGet<{ content: string }>(`/projects/${projectId}/github/file?path=${encodeURIComponent(file)}`) });

  if (ov.isLoading) return <p className="text-sm text-muted-foreground">Loading repository…</p>;
  if (ov.isError) return <p className="text-sm text-red-300" data-testid="repo-error">{errorText(ov.error)}</p>;
  const d = ov.data!;
  return (
    <Tabs defaultValue="changes">
      <TabsList><TabsTrigger value="changes" data-testid="tab-changes">Commits & PRs</TabsTrigger><TabsTrigger value="files" data-testid="tab-files">Source files ({d.file_count})</TabsTrigger></TabsList>
      <TabsContent value="changes" className="grid lg:grid-cols-2 gap-4 mt-4">
        <div className="space-y-1.5 max-h-[480px] overflow-auto">
          {d.commits.map((c) => (
            <button key={c.sha} onClick={() => setSel({ kind: "commit", ref: c.sha })} data-testid={`commit-${c.sha.slice(0, 7)}`}
              className={`w-full text-left rounded-lg border p-2.5 text-sm hover:bg-white/[0.03] ${sel?.ref === c.sha ? "border-sky-500/50" : ""}`}>
              <span className="flex items-center gap-2"><GitCommit className="size-3.5 text-sky-400" /><code className="text-xs">{c.sha.slice(0, 7)}</code> {c.message}</span>
              <span className="text-[11px] text-muted-foreground">{c.author} · {c.date.slice(0, 10)}</span>
            </button>))}
          {d.pulls.map((p) => (
            <button key={p.number} onClick={() => setSel({ kind: "pr", ref: String(p.number) })} data-testid={`pr-${p.number}`}
              className={`w-full text-left rounded-lg border p-2.5 text-sm hover:bg-white/[0.03] ${sel?.ref === String(p.number) ? "border-sky-500/50" : ""}`}>
              <span className="flex items-center gap-2"><GitPullRequest className="size-3.5 text-emerald-400" />#{p.number} {p.title} <Pill>{p.state}</Pill></span>
            </button>))}
        </div>
        <div>
          {!sel && <p className="text-sm text-muted-foreground">Pick a commit or pull request to see changed files.</p>}
          {changes.isLoading && <p className="text-sm text-muted-foreground">Loading changes…</p>}
          {changes.data?.files.map((f) => (
            <details key={f.filename} className="rounded-lg border mb-2" data-testid="changed-file">
              <summary className="cursor-pointer p-2 text-sm flex gap-2"><Pill tone={f.status === "added" ? "green" : f.status === "removed" ? "red" : "sky"}>{f.status}</Pill>{f.filename}
                <span className="text-emerald-400 text-xs">+{f.additions}</span><span className="text-red-400 text-xs">-{f.deletions}</span></summary>
              <div className="p-2"><DiffViewer diff={f.patch} /></div>
            </details>))}
        </div>
      </TabsContent>
      <TabsContent value="files" className="grid lg:grid-cols-[320px_1fr] gap-4 mt-4">
        <div className="max-h-[560px] overflow-auto rounded-lg border p-2 text-xs font-mono">
          <p className="text-[10px] uppercase tracking-wider text-sky-300 px-1 mb-1 font-sans">Key files the agent reads</p>
          {d.important_files.map((f) => <button key={f} onClick={() => setFile(f)} className="block w-full text-left px-1 py-0.5 hover:text-sky-300 truncate" data-testid="important-file">{f}</button>)}
          <p className="text-[10px] uppercase tracking-wider text-muted-foreground px-1 mt-3 mb-1 font-sans">All files</p>
          {d.files.slice(0, 400).map((f) => <button key={f} onClick={() => setFile(f)} className="block w-full text-left px-1 py-0.5 text-slate-400 hover:text-sky-300 truncate">{f}</button>)}
        </div>
        <div>{file ? (content.isLoading ? <p className="text-sm text-muted-foreground">Loading…</p> : <CodeViewer path={file} code={content.data?.content || ""} />)
          : <p className="text-sm text-muted-foreground"><FileCode2 className="inline size-4" /> Choose a file to read its source.</p>}</div>
      </TabsContent>
    </Tabs>
  );
}

export default function Repository() {
  const projectId = useProjectId();
  const setProjectId = useSetProjectId();
  const project = useProject();
  const me = useMe();
  const qc = useQueryClient();
  const { data: run } = useLatestRun();
  const [creating, setCreating] = useState(false);
  const samples = useQuery({ queryKey: ["samples"], queryFn: () => apiGet<Sample[]>("/samples") });
  const loadSample = useMutation({
    mutationFn: (key: string) => apiPost<Project>(`/samples/${key}`),
    onSuccess: (p) => { qc.invalidateQueries({ queryKey: ["projects"] }); setProjectId(p.id); setCreating(false); toast.success(`Sample project "${p.name}" created`); },
    onError: (e) => toast.error(errorText(e)),
  });
  const saved = (p: Project) => {
    qc.invalidateQueries({ queryKey: ["projects"] });
    qc.invalidateQueries({ queryKey: ["project", p.id] });
    qc.invalidateQueries({ queryKey: ["repo", p.id] });
    setProjectId(p.id);
    setCreating(false);
  };
  const d = run?.outputs.discovery;
  const editing = !creating && projectId && project.data;
  const viewer = me.data?.role === "viewer";

  return (
    <>
      <PageHeader title="Connect Repository" subtitle="Link a GitHub repository (public, or private with a token) and the URL of the running application.">
        {!viewer && <Button variant="outline" onClick={() => setCreating(true)} data-testid="new-project-btn"><Plus className="size-4" /> New project</Button>}
      </PageHeader>
      {!viewer && (
        <Section title="Try a sample project" className="mb-6" testId="samples-section">
          <div className="grid md:grid-cols-2 gap-3">
            {(samples.data || []).map((s) => (
              <div key={s.key} className="rounded-lg border p-4 flex flex-col gap-2">
                <p className="font-medium flex items-center gap-2"><Sparkles className="size-4 text-amber-300" />{s.name}</p>
                <p className="text-xs text-muted-foreground">{s.description}</p>
                <p className="text-xs font-mono text-slate-400 truncate">{s.repo_url} → {s.app_url}</p>
                <Button size="sm" className="self-start" onClick={() => loadSample.mutate(s.key)} disabled={loadSample.isPending} data-testid={`load-sample-${s.key}-btn`}>Load sample</Button>
              </div>))}
          </div>
        </Section>
      )}
      {!viewer && (
        <Section title={editing ? `Project settings · ${project.data!.name}` : "Create a project"} className="mb-6" testId="project-form-section">
          <ProjectForm project={editing ? project.data : undefined} onSaved={saved} />
        </Section>
      )}
      {projectId && <StepPanel keys={["discovery"]} />}
      {d && (
        <div className="grid lg:grid-cols-2 gap-6 mb-6">
          <Section title="What the Discovery agent understood" testId="discovery-output">
            <p className="text-sm text-slate-300 mb-3">{d.architecture_summary}</p>
            <div className="flex flex-wrap gap-1.5 mb-4">{d.tech_stack?.map((t) => <Pill key={t} tone="sky">{t}</Pill>)}</div>
            <h3 className="text-sm font-semibold mb-1">Business workflows</h3>
            <ListBlock items={d.business_workflows?.map((w) => `${w.name}: ${w.description}`)} />
            <h3 className="text-sm font-semibold mt-4 mb-1">Risk areas</h3><ListBlock items={d.risk_areas} />
          </Section>
          <Section title="Code structure" testId="discovery-structure">
            <h3 className="text-sm font-semibold mb-1">APIs</h3>
            <ListBlock items={d.apis?.map((a) => `${a.method} ${a.path} – ${a.purpose}`)} />
            <h3 className="text-sm font-semibold mt-4 mb-1">Frontend / Backend</h3><ListBlock items={[...(d.frontend || []), ...(d.backend || [])]} />
            <h3 className="text-sm font-semibold mt-4 mb-1">Data models</h3><ListBlock items={d.data_models} />
            <h3 className="text-sm font-semibold mt-4 mb-1">Existing tests</h3><ListBlock items={d.existing_tests} />
            <h3 className="text-sm font-semibold mt-4 mb-1">Live pages crawled</h3>
            <ListBlock items={d.crawl?.pages?.map((p) => `${p.url} – ${p.elements.length} elements${p.error ? ` (error: ${p.error})` : ""}`)} empty={d.crawl?.error || "None"} />
          </Section>
        </div>
      )}
      {editing && project.data!.repo_url && (
        <Section title="Repository explorer" testId="repo-explorer"><RepoExplorer projectId={projectId} /></Section>
      )}
    </>
  );
}
