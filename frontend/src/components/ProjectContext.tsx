// Remembers which project is selected (saved in the browser so it survives a reload).
import { createContext, useContext, useState } from "react";

const KEY = "qa-mitra-project";

interface Ctx {
  projectId: string;
  setProjectId: (id: string) => void;
}

const ProjectCtx = createContext<Ctx>({ projectId: "", setProjectId: () => {} });

export function ProjectProvider({ children }: { children: React.ReactNode }) {
  const [projectId, setId] = useState(() => localStorage.getItem(KEY) || "");
  const setProjectId = (id: string) => {
    localStorage.setItem(KEY, id);
    setId(id);
  };
  return <ProjectCtx.Provider value={{ projectId, setProjectId }}>{children}</ProjectCtx.Provider>;
}

export const useProjectId = () => useContext(ProjectCtx).projectId;
export const useSetProjectId = () => useContext(ProjectCtx).setProjectId;
