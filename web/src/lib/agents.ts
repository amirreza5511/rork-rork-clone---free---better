/**
 * Personal agents (Phase 19) — user-created agents with instructions, tools,
 * a provider choice, and optional recurring "autopilot" schedules.
 *
 * Honest limitation: a browser tab cannot wake itself when closed — scheduled
 * runs fire while AUN is open. Every run (manual or scheduled) is logged.
 */

const STORAGE_KEY = "aun.agents.v1";

export type AgentToolId = "web_search" | "gmail_read" | "gmail_send" | "calendar_read" | "calendar_write";

export const AGENT_TOOL_LABELS: Record<AgentToolId, string> = {
  web_search: "Web search (free, Exa)",
  gmail_read: "Read Gmail (needs Google connect)",
  gmail_send: "Send Gmail (needs Google connect)",
  calendar_read: "Read Calendar (needs Google connect)",
  calendar_write: "Create Calendar events (needs Google connect)",
};

export interface AgentRunLog {
  at: number;
  trigger: "manual" | "scheduled";
  /** Tool calls made during the run, e.g. "web_search: ai news" */
  steps: string[];
  result: string;
  error?: string;
}

export interface PersonalAgent {
  id: string;
  name: string;
  /** Tailwind-friendly accent, one of AGENT_COLORS */
  color: string;
  /** The agent's job — its system instructions */
  instructions: string;
  tools: AgentToolId[];
  /** Provider selection: "auto" | provider id (falls back to free) */
  provider: string;
  /** 0 = manual only; otherwise minutes between scheduled runs (while AUN is open) */
  intervalMin: number;
  lastRunAt: number;
  createdAt: number;
  log: AgentRunLog[];
}

export const AGENT_COLORS = ["#22d3ee", "#8b5cf6", "#f59e0b", "#10b981", "#f43f5e", "#3b82f6"] as const;

export function loadAgents(): PersonalAgent[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? (JSON.parse(raw) as PersonalAgent[]) : [];
  } catch {
    return [];
  }
}

export function saveAgents(agents: PersonalAgent[]): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(agents));
  } catch (err) {
    console.error("[agents] persist failed", err);
  }
}

export function createAgent(partial?: Partial<PersonalAgent>): PersonalAgent {
  return {
    id: `agent_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`,
    name: "New agent",
    color: AGENT_COLORS[Math.floor(Math.random() * AGENT_COLORS.length)],
    instructions: "",
    tools: ["web_search"],
    provider: "auto",
    intervalMin: 0,
    lastRunAt: 0,
    createdAt: Date.now(),
    log: [],
    ...partial,
  };
}

export function upsertAgent(agent: PersonalAgent): PersonalAgent[] {
  const agents = loadAgents();
  const idx = agents.findIndex((a) => a.id === agent.id);
  if (idx >= 0) agents[idx] = agent;
  else agents.unshift(agent);
  saveAgents(agents);
  return agents;
}

export function deleteAgent(id: string): PersonalAgent[] {
  const agents = loadAgents().filter((a) => a.id !== id);
  saveAgents(agents);
  return agents;
}

/** Appends a run log entry (keeps the most recent 30). */
export function appendRunLog(id: string, entry: AgentRunLog): PersonalAgent[] {
  const agents = loadAgents();
  const agent = agents.find((a) => a.id === id);
  if (agent) {
    agent.log = [entry, ...agent.log].slice(0, 30);
    agent.lastRunAt = entry.at;
    saveAgents(agents);
  }
  return agents;
}

/** Epoch ms of the next scheduled run, or null when manual-only. */
export function nextRunAt(agent: PersonalAgent): number | null {
  if (agent.intervalMin <= 0) return null;
  const base = agent.lastRunAt || agent.createdAt;
  return base + agent.intervalMin * 60_000;
}

const AUTO_INSTALL_KEY = "aun.agentsAutoInstall.v1";

/**
 * Ready-made agents installed automatically on first launch (manual-run only —
 * they never fire on a schedule until the user turns one on). All use only the
 * free web_search tool, so they work with zero setup. Returns names installed.
 */
export function autoInstallStarterAgents(): string[] {
  try {
    if (localStorage.getItem(AUTO_INSTALL_KEY)) return [];
    localStorage.setItem(AUTO_INSTALL_KEY, "1");
  } catch {
    return [];
  }
  if (loadAgents().length > 0) return [];
  const defaults: { name: string; color: string; instructions: string }[] = [
    {
      name: "Research assistant",
      color: "#22d3ee",
      instructions:
        "Research any topic I give you on the web. Return: a 5-bullet summary, the 3 best sources with links, and one non-obvious insight. Be honest when sources disagree.",
    },
    {
      name: "App idea validator",
      color: "#8b5cf6",
      instructions:
        "When I describe an app idea, search the web for existing competitors, estimate how crowded the market is, list what would make my version stand out, and give an honest 1-10 viability score with reasons.",
    },
    {
      name: "Tech news radar",
      color: "#f59e0b",
      instructions:
        "Search the web for today's most important AI and web-development news. Summarize the top 3 stories in bullet points with source links. Skip hype; flag anything that changes what indie builders can do.",
    },
    {
      name: "Debug detective",
      color: "#f43f5e",
      instructions:
        "I will paste an error message or stack trace. Search the web for known causes and fixes, then explain the most likely cause in plain language and give a concrete step-by-step fix.",
    },
    {
      name: "Copywriter",
      color: "#10b981",
      instructions:
        "Write landing-page copy for whatever app I describe: a punchy headline, subheadline, 3 feature blurbs, and a call-to-action. Search the web for tone inspiration from top products in the same category first.",
    },
  ];
  const installed = defaults.map((d) =>
    createAgent({ name: d.name, color: d.color, instructions: d.instructions, tools: ["web_search"], intervalMin: 0 }),
  );
  saveAgents(installed);
  return installed.map((a) => a.name);
}

export const STARTER_AGENTS: { name: string; instructions: string; tools: AgentToolId[]; intervalMin: number }[] = [
  {
    name: "Morning email briefing",
    instructions:
      "Read my recent unread emails and produce a short prioritized briefing: who wrote, what they need, what is urgent. End with a suggested action list.",
    tools: ["gmail_read"],
    intervalMin: 1440,
  },
  {
    name: "Topic watcher",
    instructions:
      "Search the web for the latest news about AI app builders. Summarize the 3 most important developments in bullet points with sources.",
    tools: ["web_search"],
    intervalMin: 360,
  },
  {
    name: "Week planner",
    instructions:
      "Read my calendar for the next 7 days and give me an honest workload review: busiest day, free slots for deep work, anything double-booked.",
    tools: ["calendar_read"],
    intervalMin: 0,
  },
];

/**
 * Copy-paste build prompt that adds an embedded AI chat agent to any generated app.
 * The generated app calls the free chat endpoint directly (or the user's own key).
 */
export function embeddedAgentPrompt(persona: string, knowledge: string): string {
  return [
    "Add an AI chat assistant to this app:",
    `- Persona/instructions: ${persona || "a friendly helpful assistant for this app"}`,
    knowledge ? `- It knows this about the app/business: ${knowledge}` : "",
    "- A floating chat button opens a chat panel; messages stream in.",
    "- Call the free chat endpoint via fetch POST to the same AI endpoint this builder uses, with a system prompt containing the persona and knowledge above.",
    "- Keep chat history in the page state; add a clear-conversation button.",
    "- Style it to match the app's existing design.",
  ]
    .filter(Boolean)
    .join("\n");
}
