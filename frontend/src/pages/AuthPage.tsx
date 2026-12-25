// Sign-in / sign-up screen: brand panel on large screens + Clerk's form.
import { Bot, GitBranch, ShieldCheck } from "lucide-react";

export default function AuthPage({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-screen flex app-glow">
      <div className="hidden lg:flex flex-1 flex-col justify-between p-12 border-r bg-[#070A12]">
        <div className="flex items-center gap-2.5">
          <div className="size-9 rounded-lg bg-gradient-to-br from-sky-400 to-emerald-400 grid place-items-center text-[#04111d] font-bold font-heading">QM</div>
          <span className="font-heading font-semibold text-lg">QA Mitra</span>
        </div>
        <div className="max-w-md">
          <h1 className="text-4xl font-semibold leading-tight">From requirements to automated testing.</h1>
          <p className="text-muted-foreground mt-3">12 AI agents work together: they explore your repository, design tests, write Playwright code, run it and explain every failure — with you approving each important step.</p>
          <div className="mt-8 space-y-3 text-sm text-slate-300">
            <p className="flex items-center gap-3"><GitBranch className="size-4 text-sky-400" /> Connect public or private GitHub repositories</p>
            <p className="flex items-center gap-3"><Bot className="size-4 text-emerald-400" /> Page Object Model tests in TypeScript</p>
            <p className="flex items-center gap-3"><ShieldCheck className="size-4 text-amber-400" /> Human approval and full audit history</p>
          </div>
        </div>
        <p className="text-xs text-muted-foreground">QA Mitra · Multi-Agentic QA Studio</p>
      </div>
      <div className="flex-1 flex items-center justify-center p-6" data-testid="auth-form-container">{children}</div>
    </div>
  );
}
