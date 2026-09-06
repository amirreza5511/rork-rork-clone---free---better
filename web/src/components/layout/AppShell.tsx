import { BadgeDollarSign, BookOpen, Bot, Brain, Clapperboard, Home, Plug, Puzzle, Scale, Settings, ShieldCheck, Sparkles, Store } from "lucide-react";
import { useEffect, useRef } from "react";
import { NavLink, Outlet } from "react-router-dom";
import { toast } from "sonner";

import { useAgentScheduler } from "@/hooks/useAgentScheduler";
import { autoInstallStarterAgents } from "@/lib/agents";
import { autoConnectDefaultMcps } from "@/lib/mcp";
import { cn } from "@/lib/utils";

interface NavItem {
  to: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  phase?: number;
}

const NAV_ITEMS: NavItem[] = [
  { to: "/", label: "Home", icon: Home },
  { to: "/agents", label: "Agents", icon: Bot },
  { to: "/connections", label: "Connections", icon: Plug },
  { to: "/libraries", label: "Libraries", icon: BookOpen },
  { to: "/media", label: "Media Studio", icon: Clapperboard },
  { to: "/mcp", label: "MCP Store", icon: Store },
  { to: "/skills", label: "Skills", icon: Sparkles },
  { to: "/memory", label: "Memory", icon: Brain },
  { to: "/plugins", label: "Plugins", icon: Puzzle },
  { to: "/sales", label: "Sales", icon: BadgeDollarSign },
  { to: "/reality", label: "Reality Check", icon: Scale },
  { to: "/verify", label: "Verify", icon: ShieldCheck },
  { to: "/settings", label: "Settings", icon: Settings },
];

/** Desktop-first shell: fixed sidebar on the left, routed content on the right. */
export function AppShell() {
  useAgentScheduler();

  // Zero-setup power: silently connect every browser-friendly MCP server and
  // install 5 ready-made agents on first launch, so the studio feels alive with
  // real tools from the very first minute. Retries every 6h; never re-adds
  // anything the user removed.
  const autoSetupRan = useRef<boolean>(false);
  useEffect(() => {
    if (autoSetupRan.current) return;
    autoSetupRan.current = true;
    const agentNames = autoInstallStarterAgents();
    if (agentNames.length > 0) {
      toast.success(`\u{1F916} Installed ${agentNames.length} ready-made agents: ${agentNames.join(", ")} \u2014 see Agents`, {
        duration: 8000,
      });
    }
    void autoConnectDefaultMcps()
      .then((names) => {
        if (names.length > 0) {
          toast.success(`\u{1F50C} Auto-connected ${names.length} MCP tool server(s): ${names.join(", ")}`, { duration: 7000 });
        }
      })
      .catch(() => undefined);
  }, []);
  return (
    <div className="flex h-screen w-full overflow-hidden">
      <aside className="hidden w-56 shrink-0 flex-col border-r border-sidebar-border bg-sidebar md:flex">
        <div className="flex items-center gap-2.5 px-5 pb-6 pt-6">
          <div className="h-8 w-8 rounded-lg bg-gradient-to-br from-cyan-400 to-violet-500 shadow-[0_0_18px_hsl(187_100%_55%/0.45)]" />
          <div className="leading-tight">
            <div className="font-display text-[13px] font-bold tracking-wide text-foreground">AUN</div>
            <div className="text-[10px] uppercase tracking-[0.22em] text-muted-foreground">Deep Mind</div>
          </div>
        </div>
        <nav className="flex flex-1 flex-col gap-1 px-3">
          {NAV_ITEMS.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.to === "/"}
              className={({ isActive }) =>
                cn(
                  "group flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium text-sidebar-foreground transition-all hover:bg-sidebar-accent hover:text-sidebar-accent-foreground",
                  isActive &&
                    "bg-sidebar-accent text-primary shadow-[inset_0_0_0_1px_hsl(187_100%_55%/0.22)]",
                )
              }
            >
              <item.icon className="h-4 w-4" />
              <span className="flex-1">{item.label}</span>
              {item.phase !== undefined && (
                <span className="rounded-md border border-border px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-wider text-muted-foreground">
                  P{item.phase}
                </span>
              )}
            </NavLink>
          ))}
        </nav>
        <div className="px-5 py-4 text-[10px] leading-relaxed text-muted-foreground/70">
          All You Need
          <br />
          Phase 6 · Providers
        </div>
      </aside>

      {/* Mobile top bar */}
      <div className="fixed inset-x-0 top-0 z-40 flex items-center gap-2 border-b border-sidebar-border bg-sidebar/90 px-4 py-3 backdrop-blur md:hidden">
        <div className="h-6 w-6 rounded-md bg-gradient-to-br from-cyan-400 to-violet-500" />
        <span className="font-display text-xs font-bold">AUN DEEP MIND</span>
      </div>

      <main className="flex-1 overflow-y-auto pt-12 md:pt-0">
        <Outlet />
      </main>
    </div>
  );
}
