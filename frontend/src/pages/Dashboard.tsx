// Dashboard: the big picture for the selected project.
import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from "@/lib/recharts";
import { GitBranch, Square } from "lucide-react";
import { format } from "date-fns";
import { apiGet } from "@/lib/api";
import { useLatestRun, useProject, useRunAction } from "@/lib/hooks";
import type { AuditEntry, Metric, RunSummary } from "@/lib/types";
import { useProjectId } from "@/components/ProjectContext";
import { NoProject, PageHeader, Section, StartRunButton, StatusBadge } from "@/components/common";
import { Pipeline } from "@/components/Pipeline";
import { Button } from "@/components/ui/button";
import { NAV } from "@/components/Layout";

function Kpi({ label, value, hint, testId, tone }: { label: string; value: React.ReactNode; hint?: string; testId: string; tone?: string }) {
  return (
    <div className="rounded-xl border bg-[#161F33]/70 p-4 fade-up" data-testid={testId}>
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className="text-2xl font-semibold font-heading mt-1.5" style={{ color: tone }}>{value}</p>
      {hint && <p className="text-[11px] text-muted-foreground mt-1">{hint}</p>}
    </div>
  );
}

export default function Dashboard() {
  const projectId = useProjectId();
  const project = useProject();
  const { data: run } = useLatestRun();
  const stop = useRunAction("stop");
  const runs = useQuery({ queryKey: ["runs", projectId], queryFn: () => apiGet<RunSummary[]>(`/projects/${projectId}/runs`), enabled: !!projectId });
  const audit = useQuery({ queryKey: ["audit", projectId], queryFn: () => apiGet<AuditEntry[]>(`/projects/${projectId}/audit`), enabled: !!projectId });

  if (!projectId) return (<><PageHeader title="Dashboard" subtitle="From Requirements to Automated Testing – AI Agents Working Together." /><NoProject /></>);

  const o = run?.outputs || {};
  const metrics: Record<string, Metric> | undefined = o.reporting?.metrics || o.coverage?.metrics;
  const ex = o.execution?.summary;
  const pending = run?.steps.filter((s) => s.status === "waiting_for_approval") || [];
  const done = run?.steps.filter((s) => s.status === "completed").length || 0;
  const repoName = o.discovery?.repo?.connected ? project.data?.repo_url.replace("https://github.com/", "") : project.data?.repo_url?.replace("https://github.com/", "");
  const chart = (runs.data || []).filter((r) => r.total > 0).slice(0, 10).reverse()
    .map((r) => ({ name: format(new Date(r.created_at), "MMM d HH:mm"), Passed: r.passed, Failed: r.failed }));

  return (
    <>
      <PageHeader title="Dashboard" subtitle={`${project.data?.name ?? ""} · From Requirements to Automated Testing – AI Agents Working Together.`}>
        {run && (run.status === "running" || run.status === "waiting") && (
          <Button variant="outline" onClick={() => stop.mutate(run.id)} data-testid="stop-workflow-btn"><Square className="size-4" /> Stop</Button>
        )}
        <StartRunButton />
      </PageHeader>

      <div className="grid grid-cols-2 md:grid-cols-4 xl:grid-cols-5 gap-3 mb-6">
        <div className="col-span-2 rounded-xl border bg-[#161F33]/70 p-4" data-testid="kpi-repository">
          <p className="text-xs text-muted-foreground">Connected repository</p>
          <p className="mt-1.5 font-medium flex items-center gap-2 truncate"><GitBranch className="size-4 text-sky-400" />{repoName || "Not connected"}</p>
          <p className="text-[11px] text-muted-foreground mt-1 truncate">{project.data?.app_url || "No application URL"}</p>
        </div>
        <Kpi testId="kpi-requirements" label="Total requirements" value={o.requirements?.requirements?.length ?? "–"} />
        <Kpi testId="kpi-scenarios" label="Test scenarios" value={o.scenarios?.scenarios?.length ?? "–"} />
        <Kpi testId="kpi-test-cases" label="Test cases" value={o.testcases?.test_cases?.length ?? "–"} />
        <Kpi testId="kpi-automated" label="Automated Playwright tests" value={o.automation?.mappings?.filter((m) => m.status === "mapped").length ?? "–"}
          hint={o.automation ? `${o.automation.mappings.filter((m) => m.status === "unresolved").length} unresolved` : undefined} />
        <Kpi testId="kpi-passed" label="Passed" value={ex?.passed ?? "–"} tone="#10B981" />
        <Kpi testId="kpi-failed" label="Failed" value={ex?.failed ?? "–"} tone="#EF4444" />
        <Kpi testId="kpi-coverage" label="Overall coverage" value={metrics?.overall?.display ?? "Not measured"} hint={metrics?.overall?.note} tone="#38BDF8" />
        <Kpi testId="kpi-pending-approvals" label="Pending approvals" value={pending.length} tone={pending.length ? "#F59E0B" : undefined} />
      </div>

      <Section title={`Agent workflow progress ${run ? `· ${done}/${run.steps.length} steps` : ""}`} className="mb-6" testId="workflow-section"
        action={run && <span className="text-xs text-muted-foreground" data-testid="run-status">Run status: <b className="text-slate-200">{run.status}</b></span>}>
        {run ? (
          <>
            <div className="h-1.5 rounded-full bg-white/5 mb-4 overflow-hidden">
              <div className="h-full bg-gradient-to-r from-sky-500 to-emerald-400 transition-[width] duration-700" style={{ width: `${(done / run.steps.length) * 100}%` }} />
            </div>
            <Pipeline run={run} />
          </>
        ) : (
          <div className="text-center py-8" data-testid="no-run-state">
            <p className="text-muted-foreground mb-4">Ready when you are. Agents will explore the repo and the live app, then pause for your approval.</p>
            <StartRunButton size="lg" testId="start-qa-workflow-empty-btn" />
          </div>
        )}
      </Section>

      <div className="grid lg:grid-cols-5 gap-6">
        <Section title="Pending human approvals" className="lg:col-span-2" testId="pending-approvals">
          {pending.length ? pending.map((s) => (
            <Link key={s.key} to={NAV.find((n) => n.steps.includes(s.key))?.path || "/"} data-testid={`pending-approval-${s.key}`}
              className="flex items-center justify-between rounded-lg border border-amber-500/30 bg-amber-500/5 p-3 mb-2 hover:bg-amber-500/10">
              <span className="text-sm">{s.title}</span><StatusBadge status={s.status} />
            </Link>
          )) : <p className="text-sm text-muted-foreground">Nothing waiting for you.</p>}
          <h3 className="text-sm font-semibold mt-6 mb-2">Recent activity</h3>
          <ul className="space-y-2 max-h-64 overflow-auto" data-testid="recent-activity">
            {(audit.data || []).slice(0, 12).map((a) => (
              <li key={a.id} className="text-xs"><span className="text-muted-foreground">{format(new Date(a.at), "MMM d HH:mm")}</span> · <b>{a.actor}</b> · {a.action}</li>
            ))}
          </ul>
        </Section>
        <Section title="Passed vs failed (recent runs)" className="lg:col-span-3" testId="pass-fail-chart">
          {chart.length ? (
            <ResponsiveContainer width="100%" height={260}>
              <BarChart data={chart}>
                <CartesianGrid stroke="rgba(255,255,255,0.06)" vertical={false} />
                <XAxis dataKey="name" tick={{ fill: "#94A3B8", fontSize: 11 }} />
                <YAxis allowDecimals={false} tick={{ fill: "#94A3B8", fontSize: 11 }} />
                <Tooltip contentStyle={{ background: "#111827", border: "1px solid rgba(255,255,255,0.1)", borderRadius: 8 }} />
                <Legend />
                <Bar dataKey="Passed" stackId="a" fill="#10B981" />
                <Bar dataKey="Failed" stackId="a" fill="#EF4444" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          ) : <p className="text-sm text-muted-foreground">No executed runs yet. Results appear after the Test Execution agent runs.</p>}
        </Section>
      </div>
    </>
  );
}
