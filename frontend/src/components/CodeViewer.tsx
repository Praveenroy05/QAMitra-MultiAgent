// Read-only code viewer with line numbers + light TypeScript highlighting, and a diff viewer.
import { useState } from "react";
import { Check, Copy } from "lucide-react";
import { Button } from "@/components/ui/button";

const TOKEN = /(\/\/.*$)|('(?:[^'\\]|\\.)*'|"(?:[^"\\]|\\.)*"|`(?:[^`\\]|\\.)*`)|\b(import|from|export|class|const|let|async|await|return|new|readonly|constructor|if|else|for|of|function|type|interface|private|public)\b|\b(test|expect|describe|page)\b/g;

function highlight(line: string) {
  const parts: React.ReactNode[] = [];
  let last = 0;
  line.replace(TOKEN, (m, comment, str, kw, fn, idx: number) => {
    if (idx > last) parts.push(line.slice(last, idx));
    const color = comment ? "#64748B" : str ? "#86EFAC" : kw ? "#38BDF8" : fn ? "#FDE047" : undefined;
    parts.push(<span key={idx} style={{ color }}>{m}</span>);
    last = idx + m.length;
    return m;
  });
  parts.push(line.slice(last));
  return parts;
}

export function CodeViewer({ code, path }: { code: string; path: string }) {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    await navigator.clipboard.writeText(code).catch(() => {});
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };
  return (
    <div className="rounded-lg border bg-[#050811] overflow-hidden" data-testid="code-viewer">
      <div className="flex items-center justify-between px-4 py-2 border-b text-xs text-muted-foreground font-mono">
        <span data-testid="code-viewer-path">{path}</span>
        <Button size="xs" variant="ghost" onClick={copy} data-testid="code-copy-btn">
          {copied ? <Check className="size-3.5" /> : <Copy className="size-3.5" />} {copied ? "Copied" : "Copy"}
        </Button>
      </div>
      <pre className="overflow-auto max-h-[560px] text-[12.5px] leading-5 font-mono p-3">
        {code.split("\n").map((l, i) => (
          <div key={i} className="flex">
            <span className="w-10 shrink-0 text-right pr-4 text-slate-600 select-none">{i + 1}</span>
            <code className="text-slate-200 whitespace-pre">{highlight(l)}</code>
          </div>
        ))}
      </pre>
    </div>
  );
}

export function DiffViewer({ diff }: { diff: string }) {
  if (!diff) return <p className="text-sm text-muted-foreground">No changes.</p>;
  return (
    <pre className="rounded-lg border bg-[#050811] overflow-auto max-h-[420px] text-[12px] leading-5 font-mono p-3" data-testid="diff-viewer">
      {diff.split("\n").map((l, i) => {
        const cls = l.startsWith("+") && !l.startsWith("+++") ? "bg-[#083321] text-[#86EFAC]"
          : l.startsWith("-") && !l.startsWith("---") ? "bg-[#3B1219] text-[#FCA5A5]"
          : l.startsWith("@@") ? "text-sky-400" : "text-slate-400";
        return <div key={i} className={`${cls} px-2 whitespace-pre`}>{l || " "}</div>;
      })}
    </pre>
  );
}
