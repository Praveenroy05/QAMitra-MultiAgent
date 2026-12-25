import type { AgentLog } from "./types";

/** Totals for the observability panel. */
export function compute(logs: AgentLog[]) {
  return { calls: logs.length, tokens: logs.reduce((n, l) => n + l.prompt_tokens + l.completion_tokens, 0) };
}
