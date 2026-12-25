// All server data hooks in one place (TanStack Query). Pages just call these.
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { ApiError, apiGet, apiPost } from "./api";
import type { DecisionIn, Me, Project, Run, SystemStatus } from "./types";
import { useProjectId } from "@/components/ProjectContext";

/** Turn any API error into a readable sentence. */
export function errorText(err: unknown): string {
  if (err instanceof ApiError) {
    const body = err.body as { detail?: unknown } | null;
    if (typeof body?.detail === "string") return body.detail;
    if (Array.isArray(body?.detail)) return "Please check the form fields.";
    if (err.status === 401) return "Please sign in again.";
    return `Request failed (${err.status})`;
  }
  return "Cannot reach the server. Please try again.";
}

export const useMe = () => useQuery({ queryKey: ["me"], queryFn: () => apiGet<Me>("/me") });

export const useSystem = () => useQuery({ queryKey: ["system"], queryFn: () => apiGet<SystemStatus>("/system/status") });

export const useProjects = () => useQuery({ queryKey: ["projects"], queryFn: () => apiGet<Project[]>("/projects") });

export function useProject() {
  const id = useProjectId();
  return useQuery({ queryKey: ["project", id], queryFn: () => apiGet<Project>(`/projects/${id}`), enabled: !!id });
}

/** Latest workflow run of the selected project. Polls every 2.5s while agents are working. */
export function useLatestRun() {
  const id = useProjectId();
  return useQuery({
    queryKey: ["run", id],
    queryFn: () => apiGet<Run | null>(`/projects/${id}/runs/latest`),
    enabled: !!id,
    refetchInterval: (q) => (q.state.data?.status === "running" ? 2500 : false),
  });
}

/** Approve / reject / request changes on a human approval step. */
export function useDecide(runId: string | undefined, gateKey: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: DecisionIn) => apiPost<Run>(`/runs/${runId}/gates/${gateKey}`, body),
    onSuccess: (_run, body) => {
      toast.success(body.decision === "approve" ? "Approved - agents continue" : "Decision recorded");
      qc.invalidateQueries({ queryKey: ["run"] });
      qc.invalidateQueries({ queryKey: ["audit"] });
    },
    onError: (e) => toast.error(errorText(e)),
  });
}

export function useStartRun() {
  const qc = useQueryClient();
  const id = useProjectId();
  return useMutation({
    mutationFn: () => apiPost<Run>(`/projects/${id}/runs`),
    onSuccess: () => {
      toast.success("QA workflow started");
      qc.invalidateQueries({ queryKey: ["run"] });
      qc.invalidateQueries({ queryKey: ["runs"] });
    },
    onError: (e) => toast.error(errorText(e)),
  });
}

export function useRunAction(action: "retry" | "stop") {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (runId: string) => apiPost<Run>(`/runs/${runId}/${action}`),
    onSuccess: () => {
      toast.success(action === "retry" ? "Retrying the failed step" : "Workflow stopped");
      qc.invalidateQueries({ queryKey: ["run"] });
    },
    onError: (e) => toast.error(errorText(e)),
  });
}
