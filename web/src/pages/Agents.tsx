import {
  Bot,
  Clock,
  Copy,
  Loader2,
  Play,
  Plus,
  Sparkles,
  Trash2,
  Users2,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import type { AgentToolId, PersonalAgent } from "@/lib/agents";
import {
  AGENT_COLORS,
  AGENT_TOOL_LABELS,
  STARTER_AGENTS,
  createAgent,
  deleteAgent,
  embeddedAgentPrompt,
  loadAgents,
  nextRunAt,
  upsertAgent,
} from "@/lib/agents";
import { googleConnected } from "@/lib/google";
import type { ProviderSelection } from "@/lib/providers";
import { availableProviders, endpointForSelection, loadProviderSettings } from "@/lib/providers";
import type { ServerAgentDef } from "@/lib/server";
import { serverConfigured, syncAgentsToServer } from "@/lib/server";
import { loadServices } from "@/lib/services";
import { cn } from "@/lib/utils";
import { runAgent } from "@/services/agentRunner";
import type { TeamRoleModels } from "@/services/subagents";
import { loadTeamSettings, saveTeamSettings } from "@/services/subagents";

const INTERVALS: { label: string; min: number }[] = [
  { label: "Manual only", min: 0 },
  { label: "Every 15 min", min: 15 },
  { label: "Hourly", min: 60 },
  { label: "Every 6 h", min: 360 },
  { label: "Daily", min: 1440 },
];

const inputClass =
  "w-full rounded-xl border border-input bg-card px-3 py-2 text-[13px] outline-none focus:border-primary/50";

function Countdown({ agent }: { agent: PersonalAgent }) {
  const [, force] = useState<number>(0);
  useEffect(() => {
    const id = window.setInterval(() => force((n) => n + 1), 10_000);
    return () => window.clearInterval(id);
  }, []);
  const next = nextRunAt(agent);
  if (next === null) return null;
  const mins = Math.max(0, Math.round((next - Date.now()) / 60_000));
  return (
    <span className="flex items-center gap-1 rounded-full border border-violet-500/30 bg-violet-500/10 px-2 py-0.5 text-[10px] font-semibold text-violet-300">
      <Clock className="h-3 w-3" /> {mins <= 0 ? "due now" : `next in ${mins}m`}
    </span>
  );
}

export default function AgentsPage() {
  const [agents, setAgents] = useState<PersonalAgent[]>(() => loadAgents());
  const [expanded, setExpanded] = useState<string | null>(null);
  const [runningId, setRunningId] = useState<string | null>(null);
  const [liveSteps, setLiveSteps] = useState<string[]>([]);
  const [team, setTeam] = useState(() => loadTeamSettings());
  const [persona, setPersona] = useState<string>("");
  const [knowledge, setKnowledge] = useState<string>("");

  const providers = useMemo(() => availableProviders(loadProviderSettings()), []);
  const google = googleConnected();

  const patchAgent = useCallback((agent: PersonalAgent) => {
    setAgents(upsertAgent(agent));
  }, []);

  const [syncing, setSyncing] = useState<boolean>(false);
  const handleSyncToServer = useCallback(async () => {
    if (syncing) return;
    setSyncing(true);
    try {
      const svc = loadServices();
      const defs: ServerAgentDef[] = loadAgents()
        .filter((a) => a.intervalMin > 0)
        .map((a) => {
          const ep = endpointForSelection(a.provider as ProviderSelection);
          return {
            id: a.id,
            name: a.name,
            prompt: "Run your scheduled job now and produce a concise report.",
            systemPrompt: a.instructions,
            intervalMinutes: a.intervalMin,
            enabled: true,
            endpoint: { url: ep.url, headers: ep.headers, model: ep.model },
            ...(svc.telegramToken && svc.telegramChatId
              ? { telegram: { token: svc.telegramToken, chatId: svc.telegramChatId } }
              : {}),
          };
        });
      if (defs.length === 0) {
        toast.error("No scheduled agents to sync — give an agent an interval first");
        return;
      }
      const count = await syncAgentsToServer(defs);
      toast.success(
        `${count} agent(s) now run on YOUR server — even with this tab closed. Honest notes: server agents run prompt-only (no Gmail/Calendar tools there yet) and results go to Telegram if connected.`,
        { duration: 12000 },
      );
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setSyncing(false);
    }
  }, [syncing]);

  const handleRun = useCallback(async (agent: PersonalAgent) => {
    setRunningId(agent.id);
    setLiveSteps([]);
    setExpanded(agent.id);
    const res = await runAgent(agent, "manual", (step) => setLiveSteps((prev) => [...prev, step]));
    setRunningId(null);
    setAgents(loadAgents());
    if (res.error) toast.error(`Run failed: ${res.error.slice(0, 120)}`);
    else toast.success("Agent finished — result in the activity log");
  }, []);

  return (
    <div className="relative mx-auto max-w-4xl px-6 py-10">
      <div className="grid-horizon pointer-events-none absolute inset-0 -z-10" />
      <div className="mb-1 flex items-center gap-3">
        <h1 className="font-display text-2xl font-bold">Agents</h1>
        <span className="rounded-full border border-primary/30 bg-primary/10 px-2.5 py-1 text-[11px] font-semibold text-primary">
          ReAct loop · runs on free AI
        </span>
      </div>
      <p className="mb-6 text-sm text-muted-foreground">
        Personal AI agents with tools and recurring jobs. Honest note: scheduled runs fire while AUN is open — a
        browser tab can't wake itself when closed. "Run now" always works.
      </p>

      <div className="mb-6 flex flex-wrap gap-2">
        <Button
          size="sm"
          onClick={() => {
            const a = createAgent();
            setAgents(upsertAgent(a));
            setExpanded(a.id);
          }}
        >
          <Plus className="mr-1.5 h-3.5 w-3.5" /> New agent
        </Button>
        {serverConfigured() && (
          <Button variant="outline" size="sm" onClick={() => void handleSyncToServer()} disabled={syncing}>
            {syncing ? "Syncing…" : "☁️ Run on my server (tab can be closed)"}
          </Button>
        )}
        {STARTER_AGENTS.map((s) => (
          <Button
            key={s.name}
            variant="outline"
            size="sm"
            onClick={() => {
              const a = createAgent({ name: s.name, instructions: s.instructions, tools: s.tools, intervalMin: s.intervalMin });
              setAgents(upsertAgent(a));
              setExpanded(a.id);
              toast.success(`Starter "${s.name}" added — customize and run it`);
            }}
          >
            <Sparkles className="mr-1.5 h-3 w-3 text-primary" /> {s.name}
          </Button>
        ))}
      </div>

      {agents.length === 0 && (
        <div className="panel-glass mb-6 rounded-2xl border border-dashed border-border p-10 text-center">
          <Bot className="mx-auto mb-3 h-10 w-10 text-muted-foreground/40" />
          <p className="text-sm text-muted-foreground">No agents yet — create one or grab a starter above.</p>
        </div>
      )}

      <div className="mb-8 space-y-4">
        {agents.map((agent) => {
          const open = expanded === agent.id;
          const isRunning = runningId === agent.id;
          return (
            <div key={agent.id} className="panel-glass animate-fade-up rounded-2xl border border-border p-5">
              <div className="flex items-center gap-3">
                <button
                  className="flex h-10 w-10 items-center justify-center rounded-xl"
                  style={{ backgroundColor: `${agent.color}22`, boxShadow: `0 0 14px ${agent.color}33` }}
                  onClick={() => setExpanded(open ? null : agent.id)}
                >
                  <Bot className="h-5 w-5" style={{ color: agent.color }} />
                </button>
                <button className="flex-1 text-left" onClick={() => setExpanded(open ? null : agent.id)}>
                  <div className="text-[14px] font-semibold">{agent.name}</div>
                  <div className="line-clamp-1 text-[12px] text-muted-foreground">
                    {agent.instructions || "No instructions yet"}
                  </div>
                </button>
                <Countdown agent={agent} />
                <Button size="sm" onClick={() => void handleRun(agent)} disabled={runningId !== null}>
                  {isRunning ? <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" /> : <Play className="mr-1.5 h-3.5 w-3.5" />}
                  Run now
                </Button>
              </div>

              {isRunning && liveSteps.length > 0 && (
                <div className="mt-3 rounded-xl border border-primary/20 bg-primary/5 p-3 font-mono text-[11px] text-primary/90">
                  {liveSteps.map((s, i) => (
                    <div key={i}>▸ {s}</div>
                  ))}
                </div>
              )}

              {open && (
                <div className="mt-4 space-y-4 border-t border-border pt-4">
                  <div className="grid gap-3 md:grid-cols-2">
                    <div>
                      <label className="mb-1 block text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">Name</label>
                      <input value={agent.name} onChange={(e) => patchAgent({ ...agent, name: e.target.value })} className={inputClass} />
                    </div>
                    <div>
                      <label className="mb-1 block text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">Color</label>
                      <div className="flex gap-2 pt-1">
                        {AGENT_COLORS.map((c) => (
                          <button
                            key={c}
                            onClick={() => patchAgent({ ...agent, color: c })}
                            className={cn("h-7 w-7 rounded-full border-2", agent.color === c ? "border-foreground" : "border-transparent")}
                            style={{ backgroundColor: c }}
                          />
                        ))}
                      </div>
                    </div>
                  </div>
                  <div>
                    <label className="mb-1 block text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">Instructions — its job</label>
                    <textarea
                      value={agent.instructions}
                      onChange={(e) => patchAgent({ ...agent, instructions: e.target.value })}
                      rows={3}
                      placeholder="e.g. Every morning summarize my unread emails and list urgent ones first."
                      className={cn(inputClass, "resize-y")}
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">Tools it may use</label>
                    <div className="flex flex-wrap gap-2">
                      {(Object.keys(AGENT_TOOL_LABELS) as AgentToolId[]).map((tool) => {
                        const active = agent.tools.includes(tool);
                        const needsGoogle = tool !== "web_search" && !google;
                        return (
                          <button
                            key={tool}
                            onClick={() =>
                              patchAgent({
                                ...agent,
                                tools: active ? agent.tools.filter((t) => t !== tool) : [...agent.tools, tool],
                              })
                            }
                            className={cn(
                              "rounded-full border px-3 py-1.5 text-[12px] transition-colors",
                              active ? "border-primary/50 bg-primary/10 text-primary" : "border-border text-muted-foreground hover:border-primary/30",
                              needsGoogle && "opacity-60",
                            )}
                            title={needsGoogle ? "Connect Google in Settings first" : undefined}
                          >
                            {AGENT_TOOL_LABELS[tool]}
                          </button>
                        );
                      })}
                    </div>
                    {!google && <p className="mt-1.5 text-[11px] text-amber-400/80">Gmail/Calendar tools activate after you connect Google in Settings.</p>}
                  </div>
                  <div className="grid gap-3 md:grid-cols-2">
                    <div>
                      <label className="mb-1 block text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">AI provider</label>
                      <select
                        value={agent.provider}
                        onChange={(e) => patchAgent({ ...agent, provider: e.target.value })}
                        className={inputClass}
                      >
                        {providers.map((p) => (
                          <option key={p.id} value={p.id} disabled={!p.ready}>
                            {p.label} {p.ready ? "" : "(no key)"}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="mb-1 block text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">Autopilot schedule</label>
                      <select
                        value={agent.intervalMin}
                        onChange={(e) => patchAgent({ ...agent, intervalMin: Number(e.target.value) })}
                        className={inputClass}
                      >
                        {INTERVALS.map((iv) => (
                          <option key={iv.min} value={iv.min}>
                            {iv.label}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  {agent.log.length > 0 && (
                    <div>
                      <label className="mb-1 block text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">Activity log</label>
                      <div className="max-h-72 space-y-2 overflow-y-auto">
                        {agent.log.map((entry, i) => (
                          <div key={i} className="rounded-xl border border-border bg-card/50 p-3">
                            <div className="mb-1 flex items-center gap-2 text-[10px] text-muted-foreground">
                              <span className={cn("rounded px-1.5 py-0.5 font-semibold uppercase", entry.trigger === "scheduled" ? "bg-violet-500/15 text-violet-300" : "bg-cyan-500/15 text-cyan-300")}>
                                {entry.trigger}
                              </span>
                              {new Date(entry.at).toLocaleString()}
                              {entry.steps.length > 0 && <span>· {entry.steps.length} steps</span>}
                            </div>
                            {entry.error ? (
                              <p className="text-[12px] text-red-400">{entry.error}</p>
                            ) : (
                              <p className="whitespace-pre-wrap text-[12px] leading-relaxed text-foreground/90">{entry.result}</p>
                            )}
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  <div className="flex justify-end">
                    <Button
                      variant="ghost"
                      size="sm"
                      className="text-red-400 hover:text-red-300"
                      onClick={() => {
                        setAgents(deleteAgent(agent.id));
                        toast.success("Agent deleted");
                      }}
                    >
                      <Trash2 className="mr-1.5 h-3.5 w-3.5" /> Delete
                    </Button>
                  </div>
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* Builder team — per-role models */}
      <section className="panel-glass animate-fade-up mb-8 rounded-2xl border border-border p-6">
        <div className="mb-3 flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-violet-500/20 to-cyan-400/20">
            <Users2 className="h-5 w-5 text-violet-300" />
          </div>
          <div>
            <h2 className="text-[15px] font-semibold">Builder team — model per role</h2>
            <p className="text-[12px] text-muted-foreground">
              Big builds run a Planner, Researcher, Designer and Reviewer/QA. Run each on a different provider (e.g.
              Reviewer on Gemini free) to build better AND cheaper.
            </p>
          </div>
        </div>
        <div className="grid gap-3 md:grid-cols-2">
          {(["planner", "researcher", "designer", "reviewer"] as (keyof TeamRoleModels)[]).map((role) => (
            <div key={role}>
              <label className="mb-1 block text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">{role}</label>
              <select
                value={team.models[role]}
                onChange={(e) => {
                  const next = { ...team, models: { ...team.models, [role]: e.target.value as ProviderSelection } };
                  setTeam(next);
                  saveTeamSettings(next);
                }}
                className={inputClass}
              >
                {providers.map((p) => (
                  <option key={p.id} value={p.id} disabled={!p.ready}>
                    {p.label} {p.ready ? "" : "(no key)"}
                  </option>
                ))}
              </select>
            </div>
          ))}
        </div>
      </section>

      {/* Embed an agent into a generated app */}
      <section className="panel-glass animate-fade-up rounded-2xl border border-border p-6">
        <div className="mb-3 flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-cyan-400/20 to-emerald-400/20">
            <Bot className="h-5 w-5 text-cyan-300" />
          </div>
          <div>
            <h2 className="text-[15px] font-semibold">Add an AI agent to a generated app</h2>
            <p className="text-[12px] text-muted-foreground">
              Define a persona, copy the prompt, paste it into any project's chat — the app ships with its own chat
              assistant powered by the free AI.
            </p>
          </div>
        </div>
        <div className="space-y-3">
          <input value={persona} onChange={(e) => setPersona(e.target.value)} placeholder="Persona — e.g. a friendly barista assistant for my coffee shop app" className={inputClass} />
          <textarea
            value={knowledge}
            onChange={(e) => setKnowledge(e.target.value)}
            rows={2}
            placeholder="What it knows — opening hours, menu, prices, FAQ…"
            className={cn(inputClass, "resize-y")}
          />
          <Button
            size="sm"
            onClick={() => {
              void navigator.clipboard.writeText(embeddedAgentPrompt(persona, knowledge));
              toast.success("Prompt copied — paste it into a project's chat");
            }}
          >
            <Copy className="mr-1.5 h-3.5 w-3.5" /> Copy build prompt
          </Button>
        </div>
      </section>
    </div>
  );
}
