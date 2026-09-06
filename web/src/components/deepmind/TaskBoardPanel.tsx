import { Bot, Check, Loader2, Network, Pause, Play, Plus, RotateCcw, Trash2, X } from "lucide-react";
import { useState } from "react";

import type { AgentTask, TaskGraph, TaskStatus } from "@/lib/agentTasks";
import { graphProgress } from "@/lib/agentTasks";
import { cn } from "@/lib/utils";

const STATUS_META: Record<TaskStatus, { label: string; dot: string; text: string }> = {
  pending: { label: "Pending", dot: "bg-slate-400", text: "text-slate-300" },
  running: { label: "Running", dot: "bg-cyan-400 animate-pulse", text: "text-cyan-300" },
  generated: { label: "Ready to merge", dot: "bg-violet-400", text: "text-violet-300" },
  "awaiting-approval": { label: "Needs approval", dot: "bg-amber-400 animate-pulse", text: "text-amber-300" },
  merging: { label: "Merging", dot: "bg-teal-400 animate-pulse", text: "text-teal-300" },
  merged: { label: "Merged", dot: "bg-emerald-400", text: "text-emerald-300" },
  failed: { label: "Failed", dot: "bg-rose-400", text: "text-rose-300" },
  blocked: { label: "Blocked", dot: "bg-zinc-500", text: "text-zinc-400" },
  cancelled: { label: "Rejected", dot: "bg-zinc-500", text: "text-zinc-400" },
};

const ROLE_COLORS: Record<AgentTask["role"], string> = {
  researcher: "bg-sky-500/15 text-sky-300",
  frontend: "bg-violet-500/15 text-violet-300",
  backend: "bg-emerald-500/15 text-emerald-300",
  database: "bg-amber-500/15 text-amber-300",
  tester: "bg-teal-500/15 text-teal-300",
  debugger: "bg-rose-500/15 text-rose-300",
  reviewer: "bg-indigo-500/15 text-indigo-300",
  architect: "bg-fuchsia-500/15 text-fuchsia-300",
  api: "bg-lime-500/15 text-lime-300",
  devops: "bg-orange-500/15 text-orange-300",
  security: "bg-red-500/15 text-red-300",
  documentation: "bg-blue-500/15 text-blue-300",
  visual_critic: "bg-pink-500/15 text-pink-300",
  browser_verifier: "bg-cyan-500/15 text-cyan-300",
  creative_director: "bg-purple-500/15 text-purple-300",
  brand_strategy: "bg-fuchsia-600/15 text-fuchsia-300",
  ux_research: "bg-sky-600/15 text-sky-300",
  information_architecture: "bg-indigo-600/15 text-indigo-300",
  ui_design: "bg-violet-600/15 text-violet-300",
  experience_3d: "bg-emerald-600/15 text-emerald-300",
  motion_design: "bg-amber-600/15 text-amber-300",
  accessibility: "bg-teal-600/15 text-teal-300",
  seo: "bg-lime-600/15 text-lime-300",
  performance: "bg-orange-600/15 text-orange-300",
  content_strategy: "bg-blue-600/15 text-blue-300",
  copywriting: "bg-rose-600/15 text-rose-300",
  qa: "bg-teal-500/15 text-teal-300",
  deployment: "bg-orange-500/15 text-orange-300",
};

interface TaskBoardPanelProps {
  graph: TaskGraph | null;
  planning: boolean;
  /** A build/chat owns the workspace — planning a new graph waits for idle. */
  busy: boolean;
  onPlan: (request: string) => void;
  onStart: () => void;
  onPause: () => void;
  onRetry: (id: string) => void;
  onApprove: (id: string) => void;
  onReject: (id: string) => void;
  onClear: () => void;
}

/**
 * Agent Tasks board (Phase 5 — additive, same compact style as the other
 * sidebar panels). Shows the task graph: roles, dependencies, owned files,
 * status, live logs, and approve/reject merge controls.
 */
export function TaskBoardPanel({ graph, planning, busy, onPlan, onStart, onPause, onRetry, onApprove, onReject, onClear }: TaskBoardPanelProps) {
  const [open, setOpen] = useState<boolean>(false);
  const [draft, setDraft] = useState<string>("");
  const [expandedId, setExpandedId] = useState<string | null>(null);

  const progress = graph ? graphProgress(graph) : null;
  const indexOf = (id: string): number => (graph ? graph.tasks.findIndex((t) => t.id === id) + 1 : 0);

  const submitPlan = () => {
    const text = draft.trim();
    if (!text || planning) return;
    onPlan(text);
    setDraft("");
    setOpen(true);
  };

  return (
    <div className="border-b border-border bg-card/40">
      <button
        onClick={() => setOpen((o) => !o)}
        className="flex w-full items-center gap-2 px-3 py-2 text-left transition-colors hover:bg-card/80"
      >
        <Network className={cn("h-3.5 w-3.5", graph && graph.status === "running" ? "text-cyan-400" : "text-muted-foreground")} />
        <span className="text-[10.5px] font-semibold uppercase tracking-wider text-muted-foreground">Agent Tasks</span>
        {progress && progress.total > 0 && (
          <span
            className={cn(
              "rounded-md px-1.5 py-0.5 text-[9.5px] font-semibold",
              graph?.status === "running" ? "bg-cyan-500/15 text-cyan-300" : graph?.status === "done" ? "bg-emerald-500/15 text-emerald-300" : "bg-muted text-muted-foreground",
            )}
          >
            {graph?.status === "done" ? "DONE" : graph?.status === "running" ? "RUNNING" : graph?.status.toUpperCase()} · {progress.merged}/{progress.total} merged
          </span>
        )}
        {progress && progress.awaiting > 0 && (
          <span className="rounded-md bg-amber-500/15 px-1.5 py-0.5 text-[9.5px] font-semibold text-amber-300">
            {progress.awaiting} awaiting approval
          </span>
        )}
        <span className="ml-auto text-[10px] text-muted-foreground">{open ? "▾" : "▸"}</span>
      </button>

      {open && (
        <div className="space-y-2 px-3 pb-3">
          {/* Plan a new graph */}
          {(!graph || graph.status === "done") && (
            <div className="flex gap-1.5">
              <input
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") submitPlan();
                }}
                placeholder="Big request — the Planner splits it into agent tasks…"
                className="h-8 min-w-0 flex-1 rounded-lg border border-border bg-background px-2.5 text-[12px] outline-none placeholder:text-muted-foreground/60 focus:border-cyan-500/50"
              />
              <button
                onClick={submitPlan}
                disabled={!draft.trim() || planning || busy}
                title={busy ? "Wait for the current build to finish" : "Plan tasks"}
                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-cyan-500/40 bg-cyan-500/10 text-cyan-300 disabled:opacity-40"
              >
                {planning ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />}
              </button>
            </div>
          )}
          {planning && (
            <p className="rounded-lg border border-cyan-500/30 bg-cyan-500/5 p-2 text-[11px] text-cyan-300">
              Planner is splitting the request into tasks…
            </p>
          )}

          {graph && (
            <>
              {/* Graph controls */}
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="min-w-0 flex-1 truncate text-[11px] text-muted-foreground" title={graph.request}>
                  “{graph.request}”
                </span>
                {graph.status === "draft" || graph.status === "paused" ? (
                  <button
                    onClick={onStart}
                    className="flex items-center gap-1 rounded-lg border border-cyan-500/40 bg-cyan-500/10 px-2 py-1 text-[11px] font-semibold text-cyan-300"
                  >
                    <Play className="h-3 w-3" /> {graph.status === "draft" ? "Start agents" : "Resume"}
                  </button>
                ) : graph.status === "running" ? (
                  <button
                    onClick={onPause}
                    className="flex items-center gap-1 rounded-lg border border-amber-500/40 bg-amber-500/10 px-2 py-1 text-[11px] font-semibold text-amber-300"
                  >
                    <Pause className="h-3 w-3" /> Pause
                  </button>
                ) : null}
                <button
                  onClick={() => {
                    if (window.confirm("Clear this task graph? Unmerged change sets are discarded (merged work stays in the project).")) onClear();
                  }}
                  title="Clear the task graph"
                  className="flex items-center gap-1 rounded-lg border border-border px-2 py-1 text-[11px] text-muted-foreground hover:text-rose-300"
                >
                  <Trash2 className="h-3 w-3" />
                </button>
              </div>

              {/* Tasks */}
              <div className="max-h-72 space-y-1 overflow-y-auto">
                {graph.tasks.map((task, i) => {
                  const meta = STATUS_META[task.status];
                  const expanded = expandedId === task.id;
                  return (
                    <div key={task.id} className={cn("rounded-lg border", expanded ? "border-cyan-500/40 bg-cyan-500/5" : "border-border bg-background/60")}>
                      <button onClick={() => setExpandedId(expanded ? null : task.id)} className="flex w-full items-center gap-1.5 px-2 py-1 text-left">
                        <span className="shrink-0 font-mono text-[9.5px] text-muted-foreground">#{i + 1}</span>
                        <span className={cn("shrink-0 rounded px-1 py-0.5 text-[8.5px] font-bold uppercase", ROLE_COLORS[task.role])}>{task.role}</span>
                        <span className="min-w-0 flex-1 truncate text-[11px]" title={task.objective}>
                          {task.objective}
                        </span>
                        {task.retryCount > 0 && (
                          <span className="shrink-0 rounded bg-muted px-1 py-0.5 text-[9px] font-semibold text-muted-foreground">↻{task.retryCount}</span>
                        )}
                        <span className={cn("h-2 w-2 shrink-0 rounded-full", meta.dot)} />
                        <span className={cn("shrink-0 text-[9.5px] font-semibold uppercase", meta.text)}>{meta.label}</span>
                      </button>

                      {/* Approval controls — always visible when needed */}
                      {task.status === "awaiting-approval" && (
                        <div className="space-y-1 border-t border-amber-500/30 px-2 py-1.5">
                          <p className="text-[10.5px] leading-relaxed text-amber-200">{task.approvalReason}</p>
                          <div className="flex gap-1.5">
                            <button
                              onClick={() => onApprove(task.id)}
                              className="flex items-center gap-1 rounded-lg border border-emerald-500/40 bg-emerald-500/10 px-2 py-1 text-[10.5px] font-semibold text-emerald-300"
                            >
                              <Check className="h-3 w-3" /> Approve merge
                            </button>
                            <button
                              onClick={() => onReject(task.id)}
                              className="flex items-center gap-1 rounded-lg border border-rose-500/40 bg-rose-500/10 px-2 py-1 text-[10.5px] font-semibold text-rose-300"
                            >
                              <X className="h-3 w-3" /> Reject
                            </button>
                          </div>
                        </div>
                      )}

                      {expanded && (
                        <div className="space-y-1.5 border-t border-border/60 px-2 py-1.5">
                          <div className="flex flex-wrap gap-x-3 gap-y-0.5 font-mono text-[9.5px] text-muted-foreground">
                            {task.dependsOn.length > 0 && <span>needs: {task.dependsOn.map((d) => `#${indexOf(d)}`).join(", ")}</span>}
                            <span>owns: {task.allowedFiles.join(", ") || "(none)"}</span>
                            {task.readOnlyFiles.length > 0 && <span>reads: {task.readOnlyFiles.join(", ")}</span>}
                          </div>
                          {task.expectedOutput && <p className="text-[10px] text-muted-foreground">expects: {task.expectedOutput}</p>}
                          {task.summary && (
                            <p className="flex items-start gap-1 text-[10.5px] text-foreground/85">
                              <Bot className="mt-0.5 h-3 w-3 shrink-0 text-violet-300" /> {task.summary}
                            </p>
                          )}
                          {task.rejectedFiles && task.rejectedFiles.length > 0 && (
                            <p className="text-[10px] text-amber-300">⚠ rejected out-of-scope files: {task.rejectedFiles.join(", ")}</p>
                          )}
                          {task.error && <p className="text-[10.5px] leading-relaxed text-rose-300">{task.error}</p>}
                          {(task.status === "failed" || task.status === "cancelled") && (
                            <button
                              onClick={() => onRetry(task.id)}
                              className="flex items-center gap-1 rounded-lg border border-cyan-500/40 bg-cyan-500/10 px-2 py-1 text-[10.5px] font-semibold text-cyan-300"
                            >
                              <RotateCcw className="h-3 w-3" /> Retry this task
                            </button>
                          )}
                          {task.logs.length > 0 && (
                            <div className="max-h-24 space-y-0.5 overflow-y-auto rounded-md bg-background/70 p-1.5 font-mono text-[9.5px] leading-relaxed text-muted-foreground">
                              {task.logs.slice(-12).map((line, j) => (
                                <div key={j} className={cn("break-all", line.includes("✗") ? "text-rose-400" : line.includes("✓") ? "text-emerald-400" : undefined)}>
                                  {line}
                                </div>
                              ))}
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
              <p className="text-[9.5px] leading-relaxed text-muted-foreground/70">
                Up to 2 non-conflicting agents generate in parallel (isolated change sets) · merges are one at a time with a checkpoint + smoke test + Reviewer before commit · database merges always ask you first.
              </p>
            </>
          )}
        </div>
      )}
    </div>
  );
}
