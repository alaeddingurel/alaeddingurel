/** Global dialogs that can be opened from anywhere (pages, command palette, shortcuts). */
import { createContext, useContext, useState, type ReactNode } from "react";
import type { ContextRef } from "../api/types";
import { LaunchDialog } from "../components/LaunchDialog";
import { NewProjectDialog } from "../components/NewProjectDialog";
import { PipelineDialog } from "../components/PipelineDialog";

type LaunchOpts = { pid: string; agentKey?: string; prompt?: string; context?: ContextRef[] };
interface Dialogs {
  launch: (o: LaunchOpts) => void;
  pipeline: (pid: string, goal?: string) => void;
  newProject: () => void;
}

const Ctx = createContext<Dialogs | null>(null);

export function DialogProvider({ children }: { children: ReactNode }) {
  const [launch, setLaunch] = useState<LaunchOpts | null>(null);
  const [pipeline, setPipeline] = useState<{ pid: string; goal?: string } | null>(null);
  const [newProject, setNewProject] = useState(false);
  return (
    <Ctx.Provider value={{ launch: setLaunch, pipeline: (pid, goal) => setPipeline({ pid, goal }), newProject: () => setNewProject(true) }}>
      {children}
      {launch && <LaunchDialog {...launch} onClose={() => setLaunch(null)} />}
      {pipeline && <PipelineDialog pid={pipeline.pid} goal={pipeline.goal} onClose={() => setPipeline(null)} />}
      {newProject && <NewProjectDialog onClose={() => setNewProject(false)} />}
    </Ctx.Provider>
  );
}

export function useDialogs() {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error("DialogProvider missing");
  return ctx;
}
