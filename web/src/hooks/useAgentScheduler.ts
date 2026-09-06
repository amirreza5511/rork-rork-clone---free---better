import { useEffect } from "react";
import { toast } from "sonner";

import { loadAgents, nextRunAt } from "@/lib/agents";
import { runAgent } from "@/services/agentRunner";

const running = new Set<string>();

/**
 * App-wide autopilot: while AUN is open, checks every 30s whether any agent's
 * scheduled run is due and fires it. Honest limitation: a closed browser tab
 * cannot wake itself — runs only happen while the app is open.
 */
export function useAgentScheduler(): void {
  useEffect(() => {
    const tick = async () => {
      const due = loadAgents().filter((a) => {
        const next = nextRunAt(a);
        return next !== null && next <= Date.now() && !running.has(a.id);
      });
      for (const agent of due) {
        running.add(agent.id);
        toast.info(`🤖 Agent "${agent.name}" — scheduled run started`);
        try {
          const res = await runAgent(agent, "scheduled");
          if (res.error) toast.error(`Agent "${agent.name}" failed: ${res.error.slice(0, 80)}`);
          else toast.success(`Agent "${agent.name}" finished — see its activity log`);
        } finally {
          running.delete(agent.id);
        }
      }
    };
    const id = window.setInterval(() => void tick(), 30_000);
    return () => window.clearInterval(id);
  }, []);
}
