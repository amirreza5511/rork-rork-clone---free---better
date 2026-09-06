import {
  BrushCleaning,
  Check,
  GripVertical,
  ListOrdered,
  Pause,
  Pencil,
  Play,
  Plus,
  RotateCcw,
  SkipForward,
  Trash2,
  X,
} from "lucide-react";
import { useMemo, useRef, useState } from "react";

import type { PromptQueue, QueueItemStatus } from "@/lib/promptQueue";
import {
  addPrompt,
  cancelQueue,
  clearCompleted,
  editPrompt,
  formatEta,
  hasRecoveringItems,
  queueStats,
  removePrompt,
  reorderQueue,
  retryFailed,
  runSelectedOnly,
  togglePauseItem,
} from "@/lib/promptQueue";
import { cn } from "@/lib/utils";

const STATUS_META: Record<QueueItemStatus, { label: string; dot: string; text: string }> = {
  waiting: { label: "Waiting", dot: "bg-slate-400", text: "text-slate-300" },
  running: { label: "Running", dot: "bg-cyan-400 animate-pulse", text: "text-cyan-300" },
  completed: { label: "Completed", dot: "bg-emerald-400", text: "text-emerald-300" },
  failed: { label: "Failed", dot: "bg-rose-400", text: "text-rose-300" },
  paused: { label: "Paused", dot: "bg-amber-400", text: "text-amber-300" },
  cancelled: { label: "Cancelled", dot: "bg-zinc-500", text: "text-zinc-400" },
};

interface QueuePanelProps {
  queue: PromptQueue;
  onUpdate: (fn: (queue: PromptQueue) => PromptQueue) => void;
  /** Aborts the CURRENT running build (Skip Current). */
  onSkipCurrent: () => void;
  building: boolean;
}

/**
 * Prompt Queue sidebar panel (patch — additive, nothing existing changed).
 * Collapsed to a single header row by default; expands in place.
 */
export function QueuePanel({ queue, onUpdate, onSkipCurrent, building }: QueuePanelProps) {
  const [open, setOpen] = useState<boolean>(queue.items.length > 0);
  const [draft, setDraft] = useState<string>("");
  const dragIndexRef = useRef<number | null>(null);
  const [dragOver, setDragOver] = useState<number | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editDraft, setEditDraft] = useState<string>("");

  const saveEdit = (id: string) => {
    const text = editDraft.trim();
    if (text) onUpdate((q) => editPrompt(q, id, text));
    setEditingId(null);
    setEditDraft("");
  };

  const stats = useMemo(() => queueStats(queue), [queue]);
  const hasRunning = queue.items.some((i) => i.status === "running");
  const hasFailed = queue.items.some((i) => i.status === "failed" || i.status === "cancelled");
  const hasPending = queue.items.some((i) => i.status === "waiting" || i.status === "paused");
  const hasCompleted = queue.items.some((i) => i.status === "completed");
  const recovering = hasRecoveringItems(queue);
  const runningItem = queue.items.find((i) => i.status === "running") ?? null;

  const submitDraft = () => {
    const text = draft.trim();
    if (!text) return;
    onUpdate((q) => addPrompt(q, text));
    setDraft("");
    setOpen(true);
  };

  return (
    <div className="border-b border-border bg-card/40">
      {/* Header row — always visible, click to expand/collapse */}
      <button
        onClick={() => setOpen((o) => !o)}
        className="flex w-full items-center gap-2 px-3 py-2 text-left transition-colors hover:bg-card/80"
      >
        <ListOrdered className={cn("h-3.5 w-3.5", queue.running ? "text-cyan-400" : "text-muted-foreground")} />
        <span className="text-[10.5px] font-semibold uppercase tracking-wider text-muted-foreground">
          Prompt Queue
        </span>
        {stats.total > 0 && (
          <span className={cn("rounded-md px-1.5 py-0.5 text-[9.5px] font-semibold", recovering ? "bg-amber-500/15 text-amber-300" : queue.running ? "bg-cyan-500/15 text-cyan-300" : "bg-muted text-muted-foreground")}>
            {recovering ? "CHECKING SERVER…" : queue.running ? "RUNNING" : hasRunning ? "FINISHING" : "PAUSED"} · {stats.remaining} left
          </span>
        )}
        <span className="ml-auto text-[10px] text-muted-foreground">{open ? "▾" : "▸"}</span>
      </button>

      {open && (
        <div className="space-y-2 px-3 pb-3">
          {/* Add prompt */}
          <div className="flex gap-1.5">
            <input
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") submitDraft();
              }}
              placeholder="Add a prompt to the queue…"
              className="h-8 min-w-0 flex-1 rounded-lg border border-border bg-background px-2.5 text-[12px] outline-none placeholder:text-muted-foreground/60 focus:border-cyan-500/50"
            />
            <button
              onClick={submitDraft}
              disabled={!draft.trim()}
              title="Add Prompt"
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-cyan-500/40 bg-cyan-500/10 text-cyan-300 transition-transform hover:scale-105 active:scale-95 disabled:opacity-40"
            >
              <Plus className="h-4 w-4" />
            </button>
          </div>

          {/* Current running item — always pinned above the list */}
          {runningItem && (
            <div className={cn("flex items-center gap-1.5 rounded-lg border px-2 py-1", runningItem.recovering ? "border-amber-500/40 bg-amber-500/5" : "border-cyan-500/40 bg-cyan-500/5")}>
              <span className={cn("h-2 w-2 shrink-0 animate-pulse rounded-full", runningItem.recovering ? "bg-amber-400" : "bg-cyan-400")} />
              <span className="min-w-0 flex-1 truncate text-[11px]" title={runningItem.prompt}>
                <span className={cn("font-semibold", runningItem.recovering ? "text-amber-300" : "text-cyan-300")}>
                  {runningItem.recovering ? "Checking server… " : "Now: "}
                </span>
                {runningItem.prompt}
              </span>
              {runningItem.serverJobId && (
                <span className="shrink-0 rounded bg-muted px-1 py-0.5 font-mono text-[9px] text-muted-foreground" title="Companion server job — this build survives reload/close">
                  ☁ {runningItem.serverJobId}
                </span>
              )}
            </div>
          )}

          {/* Progress + ETA */}
          {stats.total > 0 && (
            <div>
              <div className="flex items-center justify-between text-[10.5px] text-muted-foreground">
                <span>
                  {stats.completed}/{stats.total} done
                  {stats.failed > 0 && <span className="text-rose-400"> · {stats.failed} failed</span>}
                  {stats.cancelled > 0 && <span> · {stats.cancelled} cancelled</span>}
                </span>
                <span>{stats.remaining > 0 ? `${stats.remaining} remaining · ETA ${formatEta(stats.etaMs)}` : "queue finished"}</span>
              </div>
              <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-muted">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-cyan-400 to-violet-400 transition-all duration-500"
                  style={{ width: `${stats.progressPct}%` }}
                />
              </div>
            </div>
          )}

          {/* Queue controls */}
          {stats.total > 0 && (
            <div className="flex flex-wrap gap-1.5">
              {queue.running ? (
                <button
                  onClick={() => onUpdate((q) => ({ ...q, running: false }))}
                  className="flex items-center gap-1 rounded-lg border border-amber-500/40 bg-amber-500/10 px-2 py-1 text-[11px] font-semibold text-amber-300"
                  title="Pause Queue — the current build finishes, no next prompt starts"
                >
                  <Pause className="h-3 w-3" /> Pause
                </button>
              ) : (
                <button
                  onClick={() => onUpdate((q) => ({ ...q, running: true, selectedOnly: null }))}
                  disabled={!hasPending}
                  className="flex items-center gap-1 rounded-lg border border-emerald-500/40 bg-emerald-500/10 px-2 py-1 text-[11px] font-semibold text-emerald-300 disabled:opacity-40"
                  title="Resume Queue"
                >
                  <Play className="h-3 w-3" /> Resume
                </button>
              )}
              <button
                onClick={() => onUpdate((q) => retryFailed(q))}
                disabled={!hasFailed}
                className="flex items-center gap-1 rounded-lg border border-cyan-500/40 bg-cyan-500/10 px-2 py-1 text-[11px] font-semibold text-cyan-300 disabled:opacity-40"
                title="Retry Failed — failed & cancelled prompts go back to Waiting"
              >
                <RotateCcw className="h-3 w-3" /> Retry failed
              </button>
              <button
                onClick={onSkipCurrent}
                disabled={!hasRunning || !building}
                className="flex items-center gap-1 rounded-lg border border-violet-500/40 bg-violet-500/10 px-2 py-1 text-[11px] font-semibold text-violet-300 disabled:opacity-40"
                title="Skip Current — stops the running build, queue continues with the next prompt"
              >
                <SkipForward className="h-3 w-3" /> Skip
              </button>
              <button
                onClick={() => onUpdate((q) => clearCompleted(q))}
                disabled={!hasCompleted}
                className="flex items-center gap-1 rounded-lg border border-emerald-500/40 bg-emerald-500/10 px-2 py-1 text-[11px] font-semibold text-emerald-300 disabled:opacity-40"
                title="Clear Completed — removes finished items; running/waiting/failed items stay"
              >
                <BrushCleaning className="h-3 w-3" /> Clear done
              </button>
              <button
                onClick={() => {
                  onUpdate((q) => cancelQueue(q));
                  if (hasRunning) onSkipCurrent();
                }}
                className="flex items-center gap-1 rounded-lg border border-rose-500/40 bg-rose-500/10 px-2 py-1 text-[11px] font-semibold text-rose-300"
                title="Cancel Queue — stops everything; waiting prompts become Cancelled"
              >
                <X className="h-3 w-3" /> Cancel all
              </button>
              <label className="ml-auto flex cursor-pointer items-center gap-1.5 text-[10.5px] text-muted-foreground" title="When on, a failed prompt pauses the queue instead of continuing">
                <input
                  type="checkbox"
                  checked={queue.stopOnFailure}
                  onChange={(e) => onUpdate((q) => ({ ...q, stopOnFailure: e.target.checked }))}
                  className="h-3 w-3 accent-cyan-500"
                />
                Stop on failure
              </label>
            </div>
          )}

          {/* Items — drag & drop reorder */}
          {queue.items.length > 0 && (
            <div className="max-h-64 space-y-1 overflow-y-auto pr-0.5">
              {queue.items.map((item, index) => {
                const meta = item.recovering
                  ? { label: "Checking…", dot: "bg-amber-400 animate-pulse", text: "text-amber-300" }
                  : STATUS_META[item.status];
                const draggable = item.status !== "running";
                return (
                  <div
                    key={item.id}
                    draggable={draggable}
                    onDragStart={() => {
                      dragIndexRef.current = index;
                    }}
                    onDragOver={(e) => {
                      e.preventDefault();
                      setDragOver(index);
                    }}
                    onDragLeave={() => setDragOver((d) => (d === index ? null : d))}
                    onDrop={(e) => {
                      e.preventDefault();
                      const from = dragIndexRef.current;
                      dragIndexRef.current = null;
                      setDragOver(null);
                      if (from !== null && from !== index) onUpdate((q) => reorderQueue(q, from, index));
                    }}
                    onDragEnd={() => {
                      dragIndexRef.current = null;
                      setDragOver(null);
                    }}
                    className={cn(
                      "rounded-lg border border-border bg-background/60 px-2 py-1.5",
                      dragOver === index && "border-cyan-500/60",
                      item.status === "running" && "border-cyan-500/40 bg-cyan-500/5",
                    )}
                  >
                    <div className="flex items-center gap-1.5">
                      <GripVertical className={cn("h-3.5 w-3.5 shrink-0", draggable ? "cursor-grab text-muted-foreground/50" : "text-muted-foreground/20")} />
                      <span className={cn("h-2 w-2 shrink-0 rounded-full", meta.dot)} />
                      {editingId === item.id ? (
                        <input
                          autoFocus
                          value={editDraft}
                          onChange={(e) => setEditDraft(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === "Enter") saveEdit(item.id);
                            if (e.key === "Escape") {
                              setEditingId(null);
                              setEditDraft("");
                            }
                          }}
                          className="h-6 min-w-0 flex-1 rounded-md border border-cyan-500/50 bg-background px-1.5 text-[12px] outline-none"
                        />
                      ) : (
                        <span className="min-w-0 flex-1 truncate text-[12px]" title={item.prompt}>
                          {item.prompt}
                        </span>
                      )}
                      {(item.retryCount ?? 0) > 0 && (
                        <span className="shrink-0 rounded bg-muted px-1 py-0.5 text-[9px] font-semibold text-muted-foreground" title={`Re-queued ${item.retryCount} time(s) via Retry Failed`}>
                          ↻{item.retryCount}
                        </span>
                      )}
                      <span className={cn("shrink-0 text-[9.5px] font-semibold uppercase", meta.text)}>{meta.label}</span>
                      {editingId === item.id ? (
                        <>
                          <button
                            onClick={() => saveEdit(item.id)}
                            title="Save prompt (Enter)"
                            className="shrink-0 rounded p-0.5 text-emerald-300 hover:text-emerald-200"
                          >
                            <Check className="h-3 w-3" />
                          </button>
                          <button
                            onClick={() => {
                              setEditingId(null);
                              setEditDraft("");
                            }}
                            title="Cancel edit (Esc)"
                            className="shrink-0 rounded p-0.5 text-muted-foreground hover:text-rose-300"
                          >
                            <X className="h-3 w-3" />
                          </button>
                        </>
                      ) : (
                        item.status !== "running" &&
                        item.status !== "completed" && (
                          <button
                            onClick={() => {
                              setEditingId(item.id);
                              setEditDraft(item.prompt);
                            }}
                            title="Edit prompt — the next run uses the new text"
                            className="shrink-0 rounded p-0.5 text-muted-foreground hover:text-cyan-300"
                          >
                            <Pencil className="h-3 w-3" />
                          </button>
                        )
                      )}
                      {(item.status === "waiting" || item.status === "paused") && (
                        <button
                          onClick={() => onUpdate((q) => togglePauseItem(q, item.id))}
                          title={item.status === "paused" ? "Resume this prompt" : "Pause this prompt (queue skips it)"}
                          className="shrink-0 rounded p-0.5 text-muted-foreground hover:text-amber-300"
                        >
                          {item.status === "paused" ? <Play className="h-3 w-3" /> : <Pause className="h-3 w-3" />}
                        </button>
                      )}
                      {item.status !== "running" && (
                        <button
                          onClick={() => onUpdate((q) => runSelectedOnly(q, item.id))}
                          title="Run Selected Only — runs just this prompt, then the queue pauses"
                          className="shrink-0 rounded p-0.5 text-muted-foreground hover:text-emerald-300"
                        >
                          <Play className="h-3 w-3" />
                        </button>
                      )}
                      {item.status !== "running" && (
                        <button
                          onClick={() => onUpdate((q) => removePrompt(q, item.id))}
                          title="Remove Prompt"
                          className="shrink-0 rounded p-0.5 text-muted-foreground hover:text-rose-300"
                        >
                          <Trash2 className="h-3 w-3" />
                        </button>
                      )}
                    </div>
                    {item.logs.length > 0 && (
                      <details className="mt-1">
                        <summary className="cursor-pointer select-none text-[9.5px] font-semibold uppercase tracking-wider text-muted-foreground hover:text-foreground">
                          Logs · {item.logs.length}
                        </summary>
                        <div className="mt-1 max-h-28 space-y-0.5 overflow-y-auto font-mono text-[10px] leading-relaxed">
                          {item.logs.map((line, i) => (
                            <div
                              key={i}
                              className={cn(
                                "break-all",
                                line.startsWith("✗") || line.startsWith("⚠") ? "text-rose-400" : line.startsWith("✓") ? "text-emerald-400" : "text-muted-foreground",
                              )}
                            >
                              {line}
                            </div>
                          ))}
                        </div>
                      </details>
                    )}
                  </div>
                );
              })}
            </div>
          )}
          {queue.items.length === 0 && (
            <div className="rounded-lg border border-dashed border-border px-2.5 py-2 text-[11px] text-muted-foreground">
              Add prompts above — they run one at a time, in order, automatically. The queue survives page reloads.
            </div>
          )}
        </div>
      )}
    </div>
  );
}
