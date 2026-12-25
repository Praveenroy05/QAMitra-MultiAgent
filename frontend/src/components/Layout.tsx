// App shell: left sidebar (project switcher + the 10 workflow menus with live status dots) and the page area.
import { useState } from "react";
import { NavLink, Outlet } from "react-router-dom";
import { UserButton } from "@clerk/react";
import {
  Activity, BarChart3, CheckSquare, ClipboardList, FileText, GitBranch, LayoutDashboard, Menu, Settings, Sparkles, Terminal,
} from "lucide-react";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet";
import { Button } from "@/components/ui/button";
import { Toaster } from "@/components/ui/sonner";
import { useLatestRun, useMe, useProjects } from "@/lib/hooks";
import { STATUS, groupStatus } from "./common";
import { useProjectId, useSetProjectId } from "./ProjectContext";
import { cn } from "@/lib/utils";

// Each menu shows the combined status of the workflow steps behind it.
export const NAV = [
  { id: "dashboard", label: "Dashboard", path: "/", Icon: LayoutDashboard, steps: [] as string[] },
  { id: "connect-repo", label: "Connect Repository", path: "/repo", Icon: GitBranch, steps: ["discovery"] },
  { id: "requirements", label: "Requirements", path: "/requirements", Icon: FileText, steps: ["requirements"] },
  { id: "test-planning", label: "Test Planning", path: "/planning", Icon: ClipboardList, steps: ["planning", "gate_plan"] },
  { id: "test-cases", label: "Test Cases", path: "/test-cases", Icon: CheckSquare, steps: ["scenarios", "testcases", "coverage", "gate_testcases"] },
  { id: "automation", label: "Automation", path: "/automation", Icon: Terminal, steps: ["automation", "gate_automation", "gate_execution"] },
  { id: "execution-results", label: "Execution Results", path: "/execution", Icon: Activity, steps: ["execution"] },
  { id: "ai-analysis", label: "AI Analysis & Auto Fix", path: "/ai-analysis", Icon: Sparkles, steps: ["failure_analysis", "autofix", "gate_fixes", "validation"] },
  { id: "reports", label: "Reports", path: "/reports", Icon: BarChart3, steps: ["reporting"] },
  { id: "settings", label: "Settings", path: "/settings", Icon: Settings, steps: [] },
];

const ROLE_LABEL: Record<string, string> = { admin: "Admin", qa_engineer: "QA Engineer", viewer: "Viewer" };

function Sidebar({ onNavigate }: { onNavigate?: () => void }) {
  const projects = useProjects();
  const projectId = useProjectId();
  const setProjectId = useSetProjectId();
  const { data: run } = useLatestRun();
  const me = useMe();
  const names = Object.fromEntries((projects.data || []).map((p) => [p.id, p.name]));

  return (
    <div className="flex h-full flex-col bg-sidebar">
      <div className="px-5 pt-6 pb-4">
        <div className="flex items-center gap-2.5">
          <div className="size-9 rounded-lg bg-gradient-to-br from-sky-400 to-emerald-400 grid place-items-center text-[#04111d] font-bold font-heading">QM</div>
          <div>
            <p className="font-heading font-semibold leading-tight" data-testid="app-name">QA Mitra</p>
            <p className="text-[11px] text-muted-foreground leading-tight">Multi-Agentic QA Studio</p>
          </div>
        </div>
      </div>
      <div className="px-4 pb-4">
        <p className="text-[10px] uppercase tracking-widest text-muted-foreground mb-1.5 px-1">Project</p>
        <Select value={projectId || ""} onValueChange={(v: string) => setProjectId(v)}>
          <SelectTrigger className="w-full" data-testid="project-selector-dropdown">
            <SelectValue>{(v) => names[v as string] || "Select a project"}</SelectValue>
          </SelectTrigger>
          <SelectContent>
            {(projects.data || []).map((p) => (
              <SelectItem key={p.id} value={p.id} data-testid={`project-option-${p.id}`}>{p.name}</SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      <nav className="flex-1 overflow-y-auto px-3 space-y-0.5">
        {NAV.map((n) => {
          const st = groupStatus(run, n.steps);
          return (
            <NavLink key={n.id} to={n.path} end={n.path === "/"} onClick={onNavigate} data-testid={`nav-item-${n.id}`}
              className={({ isActive }) => cn(
                "flex items-center gap-3 rounded-lg px-3 py-2 text-sm transition-colors duration-150",
                isActive ? "bg-sky-500/10 text-sky-300" : "text-slate-400 hover:text-slate-100 hover:bg-white/[0.03]")}>
              <n.Icon className="size-4 shrink-0" />
              <span className="flex-1 truncate">{n.label}</span>
              {st && <span title={STATUS[st].label} className={cn("size-2 rounded-full", st === "in_progress" && "animate-pulse")}
                style={{ background: STATUS[st].color }} data-testid={`nav-status-${n.id}`} />}
            </NavLink>
          );
        })}
      </nav>
      <div className="border-t px-4 py-4 flex items-center gap-3">
        <UserButton />
        <div className="min-w-0">
          <p className="text-sm truncate" data-testid="current-user-email">{me.data?.email || me.data?.name || "Signed in"}</p>
          <p className="text-[11px] text-sky-300" data-testid="current-user-role">{ROLE_LABEL[me.data?.role || ""] || ""}</p>
        </div>
      </div>
    </div>
  );
}

export default function Layout() {
  const [open, setOpen] = useState(false);
  return (
    <div className="min-h-screen flex">
      <aside className="hidden lg:block w-64 shrink-0 border-r sticky top-0 h-screen">
        <Sidebar />
      </aside>
      <Sheet open={open} onOpenChange={setOpen}>
        <SheetContent side="left" className="p-0 w-72">
          <SheetTitle className="sr-only">Menu</SheetTitle>
          <Sidebar onNavigate={() => setOpen(false)} />
        </SheetContent>
      </Sheet>
      <main className="flex-1 min-w-0 app-glow">
        <div className="lg:hidden flex items-center gap-2 border-b px-4 py-3">
          <Button size="icon-sm" variant="ghost" onClick={() => setOpen(true)} data-testid="mobile-menu-btn"><Menu /></Button>
          <span className="font-heading font-semibold">QA Mitra</span>
        </div>
        <div className="px-5 md:px-10 py-8 max-w-[1400px]">
          <Outlet />
        </div>
      </main>
      <Toaster richColors />
    </div>
  );
}
