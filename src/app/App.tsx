import { useState } from "react";
import { DashboardView, WorkspaceView } from "../modules/projects";

export type AppView = "dashboard" | "workspace";

export function App() {
  const [activeView, setActiveView] = useState<AppView>("dashboard");

  if (activeView === "workspace") {
    return <WorkspaceView onBackToDashboard={() => setActiveView("dashboard")} />;
  }

  return <DashboardView onOpenWorkspace={() => setActiveView("workspace")} />;
}
