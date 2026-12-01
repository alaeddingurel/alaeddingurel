import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { StrictMode, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { createBrowserRouter, Navigate, RouterProvider } from "react-router-dom";
import { useLiveUpdates } from "./api/live";
import { Layout } from "./components/Layout";
import { DialogProvider } from "./lib/dialogs";
import { PrefsProvider } from "./lib/prefs";
import { ToastProvider } from "./lib/toast";
import { Agents } from "./pages/Agents";
import { Overview } from "./pages/Overview";
import { PipelineTemplates } from "./pages/PipelineTemplates";
import { ProjectLayout } from "./pages/ProjectLayout";
import { Settings } from "./pages/Settings";
import { Experiments } from "./pages/project/Experiments";
import { Ideas } from "./pages/project/Ideas";
import { Journal } from "./pages/project/Journal";
import { Lab } from "./pages/project/Lab";
import { Literature } from "./pages/project/Literature";
import { Monitor } from "./pages/project/Monitor";
import { Pipelines } from "./pages/project/Pipelines";
import { ProjectSettings } from "./pages/project/ProjectSettings";
import { Reports } from "./pages/project/Reports";
import { Runs } from "./pages/project/Runs";
import "./styles/index.css";

const queryClient = new QueryClient({
  defaultOptions: { queries: { staleTime: 5_000, refetchOnWindowFocus: true, retry: 1 } },
});

function Shell({ children }: { children: ReactNode }) {
  useLiveUpdates(queryClient);
  return <>{children}</>;
}

const router = createBrowserRouter([
  {
    element: <DialogProvider><Layout /></DialogProvider>,
    children: [
      { path: "/", element: <Overview /> },
      { path: "/agents", element: <Agents /> },
      { path: "/pipelines", element: <PipelineTemplates /> },
      { path: "/settings", element: <Settings /> },
      {
        path: "/projects/:pid",
        element: <ProjectLayout />,
        children: [
          { index: true, element: <Monitor /> },
          { path: "lab", element: <Lab /> },
          { path: "ideas", element: <Ideas /> },
          { path: "experiments/:eid?", element: <Experiments /> },
          { path: "literature", element: <Literature /> },
          { path: "reports/:rid?", element: <Reports /> },
          { path: "runs/:runId?", element: <Runs /> },
          { path: "pipelines", element: <Pipelines /> },
          { path: "journal", element: <Journal /> },
          { path: "settings", element: <ProjectSettings /> },
        ],
      },
      { path: "*", element: <Navigate to="/" replace /> },
    ],
  },
]);

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <PrefsProvider>
        <ToastProvider>
          <Shell>
            <RouterProvider router={router} />
          </Shell>
        </ToastProvider>
      </PrefsProvider>
    </QueryClientProvider>
  </StrictMode>,
);
