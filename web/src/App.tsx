import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter, Routes, Route } from "react-router-dom";

import { Toaster } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { AppShell } from "@/components/layout/AppShell";
import { ProjectsProvider } from "@/store/ProjectsContext";

import AgentsPage from "./pages/Agents";
import ComingSoonPage from "./pages/ComingSoon";
import ConnectionsPage from "./pages/Connections";
import LibrariesPage from "./pages/Libraries";
import HomePage from "./pages/Home";
import McpStorePage from "./pages/McpStore";
import MediaStudioPage from "./pages/MediaStudio";
import MemoryPage from "./pages/Memory";
import PluginsPage from "./pages/Plugins";
import RealityCheckPage from "./pages/RealityCheck";
import SalesPage from "./pages/Sales";
import SkillsPage from "./pages/Skills";
import NotFound from "./pages/NotFound";
import SettingsPage from "./pages/Settings";
import VerifyPage from "./pages/Verify";
import WorkspacePage from "./pages/Workspace";

const queryClient = new QueryClient();

const App = () => (
  <QueryClientProvider client={queryClient}>
    <TooltipProvider>
      <ProjectsProvider>
        <Toaster />
        <BrowserRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
          <Routes>
            <Route element={<AppShell />}>
              <Route path="/" element={<HomePage />} />
              <Route path="/workspace/:id" element={<WorkspacePage />} />
              <Route path="/agents" element={<AgentsPage />} />
              <Route path="/connections" element={<ConnectionsPage />} />
              <Route path="/libraries" element={<LibrariesPage />} />
              <Route path="/mcp" element={<McpStorePage />} />
              <Route path="/media" element={<MediaStudioPage />} />
              <Route path="/skills" element={<SkillsPage />} />
              <Route path="/memory" element={<MemoryPage />} />
              <Route path="/plugins" element={<PluginsPage />} />
              <Route path="/reality" element={<RealityCheckPage />} />
              <Route path="/verify" element={<VerifyPage />} />
              <Route path="/sales" element={<SalesPage />} />
              <Route path="/settings" element={<SettingsPage />} />
            </Route>
            {/* ADD ALL CUSTOM ROUTES ABOVE THE CATCH-ALL "*" ROUTE */}
            <Route path="*" element={<NotFound />} />
          </Routes>
        </BrowserRouter>
      </ProjectsProvider>
    </TooltipProvider>
  </QueryClientProvider>
);

export default App;
