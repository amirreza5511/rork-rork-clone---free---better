/**
 * Prompt Queue (patch) — sequential FIFO execution of build prompts.
 *
 * Pure, fully-testable state functions + localStorage persistence, keyed per
 * project. The Workspace runner effect consumes `nextQueueItem` and reports
 * results through `afterItemFinished` — only ONE build ever runs at a time
 * (the existing busy lock stays the single workspace owner).
 *
 * Honesty rules baked in:
 *  - An item interrupted by a page reload keeps its link to the SERVER JOB it
 *    started (if any): recovery asks the server for the real verdict BEFORE
 *    judging the item — still running reattaches, completed reconciles,
 *    failed/cancelled report the server's truth.
 *  - "result unknown" is used ONLY when there is no server job link, or the
 *    server no longer knows the job. An item is NEVER silently re-run (that
 *    could duplicate a build that actually completed on the companion server).
 *  - While ANY item is still awaiting its server verdict (recovering), the
 *    scheduler starts NOTHING — a refresh can never spawn a duplicate build.
 *  - Failed items do not stop the queue unless `stopOnFailure` is on.
 */

export type QueueItemStatus = "waiting" | "running" | "completed" | "failed" | "paused" | "cancelled";

export interface QueueItem {
  id: string;
  prompt: string;
  status: QueueItemStatus;
  /** Live per-prompt log lines (mirrors the build activity log), capped at 80. */
  logs: string[];
  createdAt: number;
  startedAt?: number;
  finishedAt?: number;
  error?: string;
  /** Companion-server job id — recorded the moment a server build starts for this item. */
  serverJobId?: string;
  /** How many times this item was re-queued via Retry Failed. */
  retryCount?: number;
  /**
   * True while reload-recovery is asking the server for this item's real
   * verdict. A recovering item BLOCKS the scheduler and is never judged
   * locally — the server decides.
   */
  recovering?: boolean;
  /** Timestamp of the last recovery check attempt (drives re-check scheduling). */
  lastCheckedAt?: number;
}

export interface PromptQueue {
  items: QueueItem[];
  /** Queue engine on/off. `false` = paused — the CURRENT build finishes, no next one starts. */
  running: boolean;
  /** When on, a failed item pauses the queue instead of continuing. */
  stopOnFailure: boolean;
  /** "Run Selected Only": id of the single item to run; queue pauses after it. */
  selectedOnly: string | null;
}

export type BuildVerdict = "success" | "failed" | "cancelled";

/** Verdict of a reload-recovery server check for one interrupted item. */
export type QueueRecoveryVerdict = "reattach" | "completed" | "failed" | "cancelled" | "missing" | "unreachable";

/**
 * Maps the companion server's job status to the recovery verdict for the
 * queue item that started it. `null` = the server answered but does NOT know
 * the job (404) → honest "missing". Network failure is NOT null — the caller
 * passes "unreachable" itself (the item must not be falsely failed just
 * because the check couldn't run).
 */
export function queueRecoveryVerdict(serverStatus: "queued" | "running" | "completed" | "failed" | "cancelled" | null): QueueRecoveryVerdict {
  if (serverStatus === null) return "missing";
  if (serverStatus === "queued" || serverStatus === "running") return "reattach";
  if (serverStatus === "completed") return "completed";
  if (serverStatus === "failed") return "failed";
  return "cancelled";
}

const STORAGE_KEY = "aun.promptQueue.v1";
const LOG_CAP = 80;
/** Fallback per-prompt duration for the ETA before any real sample exists. */
export const DEFAULT_PROMPT_DURATION_MS = 90_000;

export function emptyQueue(): PromptQueue {
  return { items: [], running: false, stopOnFailure: false, selectedOnly: null };
}

function readStore(): Record<string, PromptQueue> {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, PromptQueue>;
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
}

export function loadQueue(projectId: string): PromptQueue {
  const q = readStore()[projectId];
  if (!q) return emptyQueue();
  return {
    items: Array.isArray(q.items) ? q.items.map((i) => ({ ...i, logs: Array.isArray(i.logs) ? i.logs : [] })) : [],
    running: Boolean(q.running),
    stopOnFailure: Boolean(q.stopOnFailure),
    selectedOnly: q.selectedOnly ?? null,
  };
}

export function saveQueue(projectId: string, queue: PromptQueue): void {
  try {
    const store = readStore();
    store[projectId] = queue;
    localStorage.setItem(STORAGE_KEY, JSON.stringify(store));
  } catch {
    // Quota overflow must never crash the app — the queue simply won't
    // survive the next reload (core project data uses its own safer store).
  }
}

let idCounter = 0;
function nextId(): string {
  idCounter += 1;
  return `qp_${Date.now().toString(36)}_${idCounter.toString(36)}${Math.floor(Math.random() * 1e4).toString(36)}`;
}

export function addPrompt(queue: PromptQueue, prompt: string): PromptQueue {
  const trimmed = prompt.trim();
  if (!trimmed) return queue;
  const item: QueueItem = { id: nextId(), prompt: trimmed, status: "waiting", logs: [], createdAt: Date.now() };
  return { ...queue, items: [...queue.items, item] };
}

/** Remove an item. A RUNNING item cannot be removed — use Skip Current instead. */
export function removePrompt(queue: PromptQueue, id: string): PromptQueue {
  const item = queue.items.find((i) => i.id === id);
  if (!item || item.status === "running") return queue;
  return {
    ...queue,
    items: queue.items.filter((i) => i.id !== id),
    selectedOnly: queue.selectedOnly === id ? null : queue.selectedOnly,
  };
}

/**
 * Edit a queued prompt's text. Allowed for waiting / paused / failed /
 * cancelled items (a retry then runs the NEW text). A RUNNING item is never
 * editable (the build already started with the old text — editing it would
 * lie about what ran); completed items are history and stay immutable.
 */
export function editPrompt(queue: PromptQueue, id: string, newPrompt: string): PromptQueue {
  const trimmed = newPrompt.trim();
  if (!trimmed) return queue;
  return {
    ...queue,
    items: queue.items.map((i) => {
      if (i.id !== id) return i;
      if (i.status === "running" || i.status === "completed") return i;
      if (i.prompt === trimmed) return i;
      return { ...i, prompt: trimmed, logs: [...i.logs, "✏️ prompt edited — the next run uses the new text"].slice(-LOG_CAP) };
    }),
  };
}

/** Drag & drop reorder — pure index move, FIFO order is the array order. */
export function reorderQueue(queue: PromptQueue, fromIndex: number, toIndex: number): PromptQueue {
  if (fromIndex === toIndex) return queue;
  if (fromIndex < 0 || fromIndex >= queue.items.length) return queue;
  if (toIndex < 0 || toIndex >= queue.items.length) return queue;
  const items = [...queue.items];
  const [moved] = items.splice(fromIndex, 1);
  items.splice(toIndex, 0, moved);
  return { ...queue, items };
}

export function appendItemLog(queue: PromptQueue, id: string, line: string): PromptQueue {
  return {
    ...queue,
    items: queue.items.map((i) => (i.id === id ? { ...i, logs: [...i.logs, line].slice(-LOG_CAP) } : i)),
  };
}

export function setItemStatus(queue: PromptQueue, id: string, status: QueueItemStatus, log?: string): PromptQueue {
  return {
    ...queue,
    items: queue.items.map((i) => {
      if (i.id !== id) return i;
      const next: QueueItem = { ...i, status };
      if (status === "running") next.startedAt = Date.now();
      if (status === "completed" || status === "failed" || status === "cancelled") {
        next.finishedAt = Date.now();
        next.recovering = undefined;
      }
      if (log) next.logs = [...i.logs, log].slice(-LOG_CAP);
      return next;
    }),
  };
}

/** Records the companion-server job link on an item the moment its server build starts. */
export function setItemServerJob(queue: PromptQueue, id: string, serverJobId: string): PromptQueue {
  return {
    ...queue,
    items: queue.items.map((i) =>
      i.id === id
        ? { ...i, serverJobId, logs: [...i.logs, `🔗 linked to server job ${serverJobId} — the build survives reload/close`].slice(-LOG_CAP) }
        : i,
    ),
  };
}

/** True while any item is still awaiting its server verdict after a reload. */
export function hasRecoveringItems(queue: PromptQueue): boolean {
  return queue.items.some((i) => i.recovering === true);
}

/**
 * Manual single-prompt builds (sent from the chat box) also appear in the
 * queue — as the RUNNING item, added at the moment the build starts. The id
 * is caller-supplied so the runner can finish exactly this item later.
 * Chat-only messages never reach this function.
 */
export function addRunningItem(queue: PromptQueue, id: string, prompt: string): PromptQueue {
  const trimmed = prompt.trim();
  if (!trimmed || queue.items.some((i) => i.id === id)) return queue;
  const item: QueueItem = {
    id,
    prompt: trimmed,
    status: "running",
    logs: ["▶ manual build (sent from the chat box) — tracked here so a reload can recover its real result"],
    createdAt: Date.now(),
    startedAt: Date.now(),
  };
  return { ...queue, items: [...queue.items, item] };
}

/** Removes finished (completed) items — running/waiting/failed items stay. */
export function clearCompleted(queue: PromptQueue): PromptQueue {
  if (!queue.items.some((i) => i.status === "completed")) return queue;
  return { ...queue, items: queue.items.filter((i) => i.status !== "completed") };
}

/**
 * FIFO scheduler: the next item to run, or null.
 * - Queue paused → null.
 * - "Run Selected Only" active → ONLY that item (if it is waiting).
 * - Paused items are skipped, order otherwise strictly first-in-first-out.
 */
export function nextQueueItem(queue: PromptQueue): QueueItem | null {
  if (!queue.running) return null;
  // RECOVERY BLOCKS SCHEDULING: while any item is still running (a live build
  // or an active server job) or awaiting its server verdict after a reload,
  // NOTHING new starts — a refresh can never spawn a duplicate server job.
  if (queue.items.some((i) => i.status === "running" || i.recovering === true)) return null;
  if (queue.selectedOnly) {
    const sel = queue.items.find((i) => i.id === queue.selectedOnly);
    return sel && sel.status === "waiting" ? sel : null;
  }
  return queue.items.find((i) => i.status === "waiting") ?? null;
}

/**
 * Post-run transition — the single place deciding what happens after a build:
 * verdict → item status; "Run Selected Only" always pauses after its item;
 * a FAILURE pauses the queue only when stopOnFailure is on (cancelled = skip,
 * never stops the queue).
 */
export function afterItemFinished(queue: PromptQueue, id: string, verdict: BuildVerdict): PromptQueue {
  const status: QueueItemStatus = verdict === "success" ? "completed" : verdict === "cancelled" ? "cancelled" : "failed";
  const log =
    verdict === "success"
      ? "✓ completed — files committed & preview reloaded"
      : verdict === "cancelled"
        ? "⏹ skipped/cancelled — no files from this prompt"
        : "✗ failed — no files were committed (details in the chat build report)";
  let next = setItemStatus(queue, id, status, log);
  if (queue.selectedOnly === id) {
    next = { ...next, selectedOnly: null, running: false };
  } else if (verdict === "failed" && queue.stopOnFailure) {
    next = { ...next, running: false };
  }
  return next;
}

/**
 * Failed (and cancelled) items go back to waiting; queue order unchanged.
 * The server job link is cleared (a retry is a NEW run → a NEW job) and the
 * per-item retry counter increments.
 */
export function retryFailed(queue: PromptQueue): PromptQueue {
  return {
    ...queue,
    items: queue.items.map((i) => {
      if (i.status !== "failed" && i.status !== "cancelled") return i;
      const attempt = (i.retryCount ?? 0) + 1;
      return {
        ...i,
        status: "waiting" as const,
        error: undefined,
        serverJobId: undefined,
        recovering: undefined,
        retryCount: attempt,
        logs: [...i.logs, `↻ re-queued via Retry Failed (retry #${attempt})`].slice(-LOG_CAP),
      };
    }),
  };
}

/** Cancel Queue: every waiting/paused item → cancelled, engine off. The RUNNING item is aborted by the caller (Skip). */
export function cancelQueue(queue: PromptQueue): PromptQueue {
  return {
    ...queue,
    running: false,
    selectedOnly: null,
    items: queue.items.map((i) =>
      i.status === "waiting" || i.status === "paused"
        ? { ...i, status: "cancelled" as const, finishedAt: Date.now(), logs: [...i.logs, "⏹ cancelled with the queue"].slice(-LOG_CAP) }
        : i,
    ),
  };
}

/** Per-item pause toggle: waiting ⇄ paused (running/finished items unaffected). */
export function togglePauseItem(queue: PromptQueue, id: string): PromptQueue {
  return {
    ...queue,
    items: queue.items.map((i) => {
      if (i.id !== id) return i;
      if (i.status === "waiting") return { ...i, status: "paused" as const };
      if (i.status === "paused") return { ...i, status: "waiting" as const };
      return i;
    }),
  };
}

/** "Run Selected Only": re-queues the item if needed and starts the engine for just that item. */
export function runSelectedOnly(queue: PromptQueue, id: string): PromptQueue {
  const item = queue.items.find((i) => i.id === id);
  if (!item || item.status === "running") return queue;
  const items = queue.items.map((i) =>
    i.id === id && i.status !== "waiting"
      ? { ...i, status: "waiting" as const, error: undefined, serverJobId: undefined, recovering: undefined, logs: [...i.logs, "▶ Run Selected Only"].slice(-LOG_CAP) }
      : i,
  );
  return { ...queue, items, selectedOnly: id, running: true };
}

/**
 * Reload recovery — recovery-order fix (Phase 1):
 *  - A running item WITH a server job link is NOT judged locally: it stays
 *    Running in a visible "checking…" state (`recovering: true`) and the
 *    Workspace asks the server for the real verdict (`resolveRecovery`).
 *    While it is recovering, the scheduler starts NOTHING.
 *  - A running item WITHOUT a server job link (pure in-browser build — the
 *    stream died with the page) is honestly marked FAILED "result unknown",
 *    never silently restarted. The user re-runs it via Retry Failed.
 * Everything else (order, states, engine on/off) survives as persisted.
 */
export function recoverQueueOnLoad(queue: PromptQueue): PromptQueue {
  return {
    ...queue,
    items: queue.items.map((i) => {
      if (i.status !== "running") return i;
      if (i.serverJobId) {
        return {
          ...i,
          recovering: true,
          logs: [
            ...i.logs,
            `🔍 page reloaded — asking the companion server about job ${i.serverJobId} before judging this item…`,
          ].slice(-LOG_CAP),
        };
      }
      return {
        ...i,
        status: "failed" as const,
        finishedAt: i.finishedAt ?? Date.now(),
        error: "interrupted by page reload — result unknown",
        logs: [
          ...i.logs,
          "⚠ interrupted by page reload — build result unknown; if the reconnect banner recovered it, this app is already updated. Use Retry Failed to run it again.",
        ].slice(-LOG_CAP),
      };
    }),
  };
}

/**
 * Applies the server's verdict to ONE recovering item (recovery-order fix):
 *  - "reattach": still queued/running server-side → item stays Running, the
 *    Workspace reattaches (never restarts); recovering flag cleared.
 *  - "completed": finished while the page was closed → item stays Running
 *    while the result is collected & committed EXACTLY ONCE by the reattach
 *    flow (which then marks it completed via `finishItemByServerJob`).
 *  - "failed" / "cancelled": the server's real verdict, with its real error.
 *  - "missing": the server no longer knows the job → honest "result unknown".
 *  - "unreachable": server couldn't be asked → item STAYS recovering (visible
 *    "checking…"), only `lastCheckedAt` moves so the caller re-checks later.
 */
export function resolveRecovery(queue: PromptQueue, id: string, verdict: QueueRecoveryVerdict, serverError?: string): PromptQueue {
  return {
    ...queue,
    items: queue.items.map((i) => {
      if (i.id !== id || i.recovering !== true) return i;
      const push = (line: string) => (i.logs[i.logs.length - 1] === line ? i.logs : [...i.logs, line].slice(-LOG_CAP));
      switch (verdict) {
        case "unreachable":
          return { ...i, lastCheckedAt: Date.now(), logs: push("⚠ verdict pending — server unreachable or workspace busy; this item is NOT failed, re-checking shortly…") };
        case "reattach":
          return { ...i, recovering: undefined, lastCheckedAt: Date.now(), logs: push(`🔌 job ${i.serverJobId} is still running on the companion server — reattaching (never restarted)`) };
        case "completed":
          return { ...i, recovering: undefined, lastCheckedAt: Date.now(), logs: push(`✓ job ${i.serverJobId} finished on the server while the page was closed — collecting the result & committing once…`) };
        case "failed":
          return {
            ...i,
            status: "failed" as const,
            recovering: undefined,
            finishedAt: Date.now(),
            error: serverError || "failed on the companion server",
            logs: push(`✗ failed on the server: ${(serverError || "every provider failed").slice(0, 200)}`),
          };
        case "cancelled":
          return {
            ...i,
            status: "cancelled" as const,
            recovering: undefined,
            finishedAt: Date.now(),
            logs: push("⏹ cancelled on the server while the page was closed"),
          };
        case "missing":
          return {
            ...i,
            status: "failed" as const,
            recovering: undefined,
            finishedAt: Date.now(),
            error: `interrupted — result unknown (the server no longer knows job ${i.serverJobId})`,
            logs: push(`⚠ the server no longer knows job ${i.serverJobId} — result unknown. Use Retry Failed to run it again.`),
          };
      }
    }),
  };
}

/**
 * Finishes the RUNNING item linked to a server job — used by the reattach
 * flow so a build recovered after reload lands its verdict on the right queue
 * item. No-op when no running item carries that link (e.g. already finished —
 * this is what makes the commit-side effects exactly-once at the queue level).
 */
export function finishItemByServerJob(queue: PromptQueue, serverJobId: string, verdict: BuildVerdict, error?: string): PromptQueue {
  const item = queue.items.find((i) => i.serverJobId === serverJobId && i.status === "running");
  if (!item) return queue;
  let next = afterItemFinished(queue, item.id, verdict);
  if (error) {
    next = { ...next, items: next.items.map((i) => (i.id === item.id ? { ...i, error: error.slice(0, 300) } : i)) };
  }
  return next;
}

export interface QueueStats {
  total: number;
  completed: number;
  failed: number;
  cancelled: number;
  remaining: number;
  progressPct: number;
  etaMs: number;
}

/** Progress + ETA. ETA = remaining × average duration of completed items (fallback 90s). */
export function queueStats(queue: PromptQueue): QueueStats {
  const total = queue.items.length;
  const completed = queue.items.filter((i) => i.status === "completed").length;
  const failed = queue.items.filter((i) => i.status === "failed").length;
  const cancelled = queue.items.filter((i) => i.status === "cancelled").length;
  const remaining = queue.items.filter((i) => i.status === "waiting" || i.status === "running" || i.status === "paused").length;
  const done = completed + failed + cancelled;
  const durations = queue.items
    .filter((i) => i.status === "completed" && i.startedAt && i.finishedAt && i.finishedAt > i.startedAt)
    .map((i) => (i.finishedAt as number) - (i.startedAt as number));
  const avg = durations.length > 0 ? durations.reduce((a, b) => a + b, 0) / durations.length : DEFAULT_PROMPT_DURATION_MS;
  return {
    total,
    completed,
    failed,
    cancelled,
    remaining,
    progressPct: total === 0 ? 0 : Math.round((done / total) * 100),
    etaMs: Math.round(remaining * avg),
  };
}

/** Human ETA: "~45s", "~3m 20s", "~1h 05m". */
export function formatEta(ms: number): string {
  if (ms <= 0) return "0s";
  const s = Math.round(ms / 1000);
  if (s < 60) return `~${s}s`;
  const m = Math.floor(s / 60);
  if (m < 60) return `~${m}m ${String(s % 60).padStart(2, "0")}s`;
  const h = Math.floor(m / 60);
  return `~${h}h ${String(m % 60).padStart(2, "0")}m`;
}
