// Human-in-the-loop approval bar: Approve, Reject or Request Modifications (with a comment).
import { useState } from "react";
import { CheckCircle2, MessageSquareWarning, ShieldCheck, XCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Checkbox } from "@/components/ui/checkbox";
import { useDecide, useMe, useSystem } from "@/lib/hooks";
import type { Browser, Run } from "@/lib/types";
import { StatusBadge } from "./common";

const BROWSERS: Browser[] = ["chromium", "firefox", "webkit"];

export function ApprovalPanel({ run, gateKey, fixIds, allowChanges = true }: {
  run: Run; gateKey: string; fixIds?: string[]; allowChanges?: boolean;
}) {
  const step = run.steps.find((s) => s.key === gateKey);
  const decide = useDecide(run.id, gateKey);
  const me = useMe();
  const sys = useSystem();
  const [comment, setComment] = useState("");
  const [browsers, setBrowsers] = useState<Browser[]>(["chromium"]);
  if (!step) return null;
  const waiting = step.status === "waiting_for_approval";
  const canAct = me.data?.role !== "viewer";

  const send = (decision: "approve" | "reject" | "request_changes") =>
    decide.mutate({ decision, comment, browsers, fix_ids: fixIds }, { onSuccess: () => setComment("") });

  return (
    <div data-testid={`approval-panel-${gateKey}`}
      className={`rounded-xl border p-5 mb-6 ${waiting ? "border-amber-500/40 bg-amber-500/[0.06] agent-waiting" : "bg-card"}`}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <ShieldCheck className="size-5 text-amber-400" />
          <div>
            <p className="font-semibold">{step.title}</p>
            <p className="text-xs text-muted-foreground">{step.description}</p>
          </div>
        </div>
        <StatusBadge status={step.status} testId={`approval-status-${gateKey}`} />
      </div>
      {step.summary && <p className="text-sm text-emerald-300 mt-3">{step.summary}</p>}
      {step.error && <p className="text-sm text-red-300 mt-3">{step.error}</p>}
      {waiting && !canAct && <p className="text-sm text-muted-foreground mt-3">Waiting for a QA engineer or admin to review.</p>}
      {waiting && canAct && (
        <div className="mt-4 space-y-3">
          {gateKey === "gate_execution" && (
            <div className="flex flex-wrap gap-4" data-testid="browser-select">
              {BROWSERS.map((b) => {
                const installed = sys.data?.browsers?.[b] ?? b === "chromium";
                return (
                  <label key={b} className={`flex items-center gap-2 text-sm ${installed ? "" : "opacity-50"}`}>
                    <Checkbox data-testid={`browser-${b}-checkbox`} disabled={!installed} checked={browsers.includes(b)}
                      onCheckedChange={(v) => setBrowsers((cur) => (v ? [...cur, b] : cur.filter((x) => x !== b)))} />
                    <span className="capitalize">{b}</span>
                    {!installed && <span className="text-xs text-muted-foreground">(not installed on server)</span>}
                  </label>
                );
              })}
            </div>
          )}
          <Textarea placeholder="Comment (required to reject or request modifications)" value={comment}
            onChange={(e) => setComment(e.target.value)} data-testid="approval-comment-input" className="min-h-16" />
          <div className="flex flex-wrap gap-2">
            <Button onClick={() => send("approve")} disabled={decide.isPending || (gateKey === "gate_execution" && !browsers.length)}
              data-testid="approval-approve-btn" className="bg-emerald-600 hover:bg-emerald-500">
              <CheckCircle2 className="size-4" /> {gateKey === "gate_fixes" ? `Approve & apply ${fixIds?.length ?? 0} fix(es)` : "Approve & Continue"}
            </Button>
            {allowChanges && (
              <Button variant="outline" onClick={() => send("request_changes")} disabled={decide.isPending || !comment.trim()}
                data-testid="approval-modify-btn">
                <MessageSquareWarning className="size-4" /> Request Modifications
              </Button>
            )}
            <Button variant="destructive" onClick={() => send("reject")} disabled={decide.isPending || !comment.trim()}
              data-testid="approval-reject-btn">
              <XCircle className="size-4" /> Reject
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
