// Visual workflow: every agent and approval step as a card, connected in order.
import { Link } from "react-router-dom";
import {
  AlertTriangle, CalendarCheck2, Code2, FileBarChart, FileSearch, FolderGit2, ListChecks, PieChart, PlayCircle, ShieldCheck,
  Workflow, Wrench, BadgeCheck,
} from "lucide-react";
import type { Run } from "@/lib/types";
import { STATUS, StatusBadge } from "./common";
import { NAV } from "./Layout";
import { cn } from "@/lib/utils";

const ICONS: Record<string, typeof Code2> = {
  discovery: FolderGit2, requirements: FileSearch, planning: CalendarCheck2, scenarios: Workflow, testcases: ListChecks,
  coverage: PieChart, automation: Code2, execution: PlayCircle, failure_analysis: AlertTriangle, autofix: Wrench,
  validation: BadgeCheck, reporting: FileBarChart,
};

const pathFor = (key: string) => NAV.find((n) => n.steps.includes(key))?.path || "/";

export function Pipeline({ run }: { run: Run }) {
  return (
    <div className="grid gap-3" style={{ gridTemplateColumns: "repeat(auto-fill, minmax(190px, 1fr))" }} data-testid="agent-pipeline">
      {run.steps.map((s, i) => {
        const Icon = s.kind === "gate" ? ShieldCheck : ICONS[s.key] || Code2;
        const color = STATUS[s.status].color;
        return (
          <Link to={pathFor(s.key)} key={s.key} data-testid={`agent-node-${s.key}`}
            className={cn("group relative rounded-xl border p-3.5 bg-[#0f1626] hover:-translate-y-0.5 transition-transform duration-200",
              s.status === "in_progress" && "agent-active border-sky-500/50",
              s.status === "waiting_for_approval" && "agent-waiting border-amber-500/50",
              s.status === "completed" && "border-emerald-500/25",
              s.status === "failed" && "border-red-500/50")}>
            <div className="flex items-center justify-between">
              <span className="text-[10px] font-mono text-muted-foreground">
                {String(i + 1).padStart(2, "0")} · {s.kind === "gate" ? "HUMAN" : `AGENT ${s.agent}`}
              </span>
              <Icon className="size-4" style={{ color }} />
            </div>
            <p className="text-sm font-medium mt-2 leading-snug">{s.title}</p>
            <div className="mt-2"><StatusBadge status={s.status} /></div>
            {s.status === "in_progress" && <div className="flow-line h-0.5 mt-3 rounded" />}
          </Link>
        );
      })}
    </div>
  );
}
