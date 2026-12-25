// Small shared building blocks used by every page. Kept in one file so it is easy to find.
import { Link } from "react-router-dom";
import { AlertTriangle, CheckCircle2, Circle, Clock, Loader2, RotateCcw, XCircle } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { useLatestRun, useMe, useRunAction, useStartRun } from "@/lib/hooks";
import type { Run, Step, StepStatus } from "@/lib/types";
import { useProjectId } from "./ProjectContext";
import { cn } from "@/lib/utils";

export const STATUS: Record<StepStatus, { label: string; color: string; bg: string; Icon: typeof Circle }> = {
  pending: { label: "Pending", color: "#64748B", bg: "rgba(100,116,139,0.12)", Icon: Circle },
  in_progress: { label: "In Progress", color: "#38BDF8", bg: "rgba(56,189,248,0.12)", Icon: Loader2 },
  completed: { label: "Completed", color: "#10B981", bg: "rgba(16,185,129,0.12)", Icon: CheckCircle2 },
  failed: { label: "Failed", color: "#EF4444", bg: "rgba(239,68,68,0.12)", Icon: XCircle },
  waiting_for_approval: { label: "Waiting for Approval", color: "#F59E0B", bg: "rgba(245,158,11,0.12)", Icon: Clock },
};

export function StatusBadge({ status, testId }: { status: StepStatus; testId?: string }) {
  const s = STATUS[status];
  return (
    <span
      data-testid={testId}
      className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-medium whitespace-nowrap"
      style={{ color: s.color, background: s.bg }}
    >
      <s.Icon className={cn("size-3.5", status === "in_progress" && "animate-spin")} />
      {s.label}
    </span>
  );
}

/** Combined status of several steps (used for sidebar dots). */
export function groupStatus(run: Run | null | undefined, keys: string[]): StepStatus | null {
  if (!run) return null;
  const steps = run.steps.filter((s) => keys.includes(s.key));
  if (!steps.length) return null;
  for (const st of ["failed", "waiting_for_approval", "in_progress"] as StepStatus[])
    if (steps.some((s) => s.status === st)) return st;
  if (steps.every((s) => s.status === "completed")) return "completed";
  return steps.some((s) => s.status === "completed") ? "in_progress" : "pending";
}

export function PageHeader({ title, subtitle, children }: { title: string; subtitle?: string; children?: React.ReactNode }) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-4 mb-6">
      <div>
        <h1 className="text-2xl md:text-3xl font-semibold tracking-tight" data-testid="page-title">{title}</h1>
        {subtitle && <p className="text-sm text-muted-foreground mt-1 max-w-2xl">{subtitle}</p>}
      </div>
      <div className="flex flex-wrap gap-2">{children}</div>
    </div>
  );
}

export function Section({ title, children, className, action, testId }: {
  title: string; children: React.ReactNode; className?: string; action?: React.ReactNode; testId?: string;
}) {
  return (
    <section data-testid={testId} className={cn("rounded-xl border bg-card p-5 fade-up", className)}>
      <div className="flex items-center justify-between gap-2 mb-4">
        <h2 className="text-base font-semibold">{title}</h2>
        {action}
      </div>
      {children}
    </section>
  );
}

export function ListBlock({ items, empty = "None" }: { items?: (string | undefined)[]; empty?: string }) {
  const list = (items || []).filter(Boolean);
  if (!list.length) return <p className="text-sm text-muted-foreground">{empty}</p>;
  return (
    <ul className="space-y-1.5 text-sm">
      {list.map((t, i) => (
        <li key={i} className="flex gap-2"><span className="text-sky-400">•</span><span>{typeof t === "string" ? t : JSON.stringify(t)}</span></li>
      ))}
    </ul>
  );
}

export function Pill({ children, tone = "slate" }: { children: React.ReactNode; tone?: "slate" | "green" | "red" | "amber" | "sky" }) {
  const tones = {
    slate: "bg-slate-500/15 text-slate-300", green: "bg-emerald-500/15 text-emerald-300",
    red: "bg-red-500/15 text-red-300", amber: "bg-amber-500/15 text-amber-300", sky: "bg-sky-500/15 text-sky-300",
  };
  return <span className={cn("inline-block rounded-md px-2 py-0.5 text-xs font-medium", tones[tone])}>{children}</span>;
}

export const levelTone = (v?: string) => (v === "high" ? "red" : v === "medium" ? "amber" : "slate") as "red" | "amber" | "slate";

/** Shown when no project is selected yet. */
export function NoProject() {
  return (
    <div className="rounded-xl border border-dashed p-10 text-center" data-testid="no-project-state">
      <h2 className="text-lg font-semibold">No project selected</h2>
      <p className="text-sm text-muted-foreground mt-1">Connect a repository or load a sample project to begin.</p>
      <Link to="/repo" className={cn(buttonVariants(), "mt-4")} data-testid="go-connect-repo-btn">Connect Repository</Link>
    </div>
  );
}

export function StartRunButton({ size = "default", testId = "start-qa-workflow-btn" }: { size?: "default" | "lg"; testId?: string }) {
  const start = useStartRun();
  const me = useMe();
  const { data: run } = useLatestRun();
  const active = run && (run.status === "running" || run.status === "waiting");
  if (me.data?.role === "viewer") return null;
  return (
    <Button size={size} onClick={() => start.mutate()} disabled={start.isPending || !!active} data-testid={testId}>
      {start.isPending ? <Loader2 className="size-4 animate-spin" /> : null}
      {active ? "Workflow in progress" : run ? "Start New QA Workflow" : "Start QA Workflow"}
    </Button>
  );
}

/** Shows the agents behind a page: status, what they produced, and errors with Retry. */
export function StepPanel({ keys }: { keys: string[] }) {
  const { data: run } = useLatestRun();
  const retry = useRunAction("retry");
  if (!run) return null;
  const steps = run.steps.filter((s) => keys.includes(s.key));
  return (
    <div className="grid gap-3 mb-6" style={{ gridTemplateColumns: `repeat(auto-fit, minmax(240px, 1fr))` }}>
      {steps.map((s: Step) => (
        <div key={s.key} data-testid={`step-card-${s.key}`}
          className={cn("rounded-xl border bg-card/70 p-4 transition-colors",
            s.status === "in_progress" && "agent-active border-sky-500/40",
            s.status === "waiting_for_approval" && "agent-waiting border-amber-500/40")}>
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs uppercase tracking-wider text-muted-foreground">
              {s.kind === "agent" ? `Agent ${s.agent}` : "Human approval"}
            </span>
            <StatusBadge status={s.status} testId={`step-status-${s.key}`} />
          </div>
          <p className="font-medium mt-2">{s.title}</p>
          <p className="text-xs text-muted-foreground mt-0.5">{s.status === "in_progress" ? `Working: ${s.description.toLowerCase()}…` : s.description}</p>
          {s.summary && <p className="text-sm mt-2 text-slate-300" data-testid={`step-summary-${s.key}`}>{s.summary}</p>}
          {s.error && (
            <div className="mt-2 rounded-md bg-red-500/10 p-2 text-sm text-red-300 flex gap-2" data-testid={`step-error-${s.key}`}>
              <AlertTriangle className="size-4 shrink-0 mt-0.5" /> <span>{s.error}</span>
            </div>
          )}
          {s.status === "failed" && s.kind === "agent" && run.status === "failed" && (
            <Button size="sm" variant="outline" className="mt-3" onClick={() => retry.mutate(run.id)} disabled={retry.isPending}
              data-testid={`retry-step-${s.key}`}>
              <RotateCcw className="size-3.5" /> Retry
            </Button>
          )}
        </div>
      ))}
    </div>
  );
}

/** Wraps a page that needs a selected project and a workflow run. */
export function NeedsRun({ children, waitingFor }: { children: (run: Run) => React.ReactNode; waitingFor: string }) {
  const projectId = useProjectId();
  const { data: run, isLoading, isError } = useLatestRun();
  if (!projectId) return <NoProject />;
  if (isLoading) return <p className="text-sm text-muted-foreground">Loading…</p>;
  if (isError) return <p className="text-sm text-red-300" data-testid="load-error">Could not load workflow data.</p>;
  if (!run)
    return (
      <div className="rounded-xl border border-dashed p-10 text-center" data-testid="no-run-state">
        <p className="text-muted-foreground mb-4">No workflow has run yet. {waitingFor}</p>
        <StartRunButton testId="start-qa-workflow-empty-btn" />
      </div>
    );
  return <>{children(run)}</>;
}

export function Waiting({ text }: { text: string }) {
  return <p className="text-sm text-muted-foreground py-6 text-center" data-testid="waiting-state">{text}</p>;
}

export { Badge };
