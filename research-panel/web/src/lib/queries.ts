import { useQuery } from "@tanstack/react-query";
import { useMemo } from "react";
import { useMatch } from "react-router-dom";
import { api } from "../api/client";
import type { Agent } from "../api/types";

export const useProjects = () => useQuery({ queryKey: ["projects"], queryFn: api.projects });
export const useProject = (pid: string) => useQuery({ queryKey: ["project", pid], queryFn: () => api.project(pid) });
export const useSettings = () => useQuery({ queryKey: ["settings"], queryFn: api.settings });
export const useHealth = () => useQuery({ queryKey: ["health"], queryFn: api.health, refetchInterval: 30_000 });

export function useAgents() {
  const q = useQuery({ queryKey: ["agents"], queryFn: api.agents });
  const byKey = useMemo(() => {
    const m: Record<string, Agent> = {};
    (q.data ?? []).forEach((a) => (m[a.key] = a));
    return m;
  }, [q.data]);
  return { ...q, agents: q.data ?? [], byKey };
}

export const useActiveRuns = () => useQuery({ queryKey: ["runs", "active"], queryFn: () => api.allRuns({ status: "active" }) });

/** The project id in the URL, usable from layout-level components (useParams only sees parent routes). */
export function useCurrentPid(): string | undefined {
  const match = useMatch("/projects/:pid/*");
  return match?.params.pid;
}
