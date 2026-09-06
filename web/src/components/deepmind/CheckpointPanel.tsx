import { ArrowLeftRight, FileClock, RotateCcw, Star, Undo2 } from "lucide-react";
import { useMemo, useState } from "react";

import type { Checkpoint, CheckpointStore } from "@/lib/checkpoints";
import { compareFileSets, latestStable, reconstructFiles } from "@/lib/checkpoints";
import type { ProjectFile } from "@/lib/types";
import { cn } from "@/lib/utils";

const KIND_META: Record<Checkpoint["kind"], { label: string; cls: string }> = {
  "pre-build": { label: "PRE", cls: "bg-slate-500/15 text-slate-300" },
  "post-build": { label: "BUILD", cls: "bg-emerald-500/15 text-emerald-300" },
  rollback: { label: "ROLLBACK", cls: "bg-amber-500/15 text-amber-300" },
};

interface CheckpointPanelProps {
  store: CheckpointStore | null;
  currentFiles: ProjectFile[];
  /** A build/chat owns the workspace — rollback and restores are blocked. */
  busy: boolean;
  onRollback: (seq: number) => void;
  onRestoreFile: (seq: number, path: string) => void;
  onToggleStable: (seq: number) => void;
}

function timeLabel(ts: number): string {
  const d = new Date(ts);
  return `${d.getHours().toString().padStart(2, "0")}:${d.getMinutes().toString().padStart(2, "0")}`;
}

/**
 * Checkpoint & Rollback sidebar panel (Phase 3 — additive, same compact style
 * as the Queue and Memory panels). Preview-first: expanding a checkpoint shows
 * exactly which files a rollback would change before anything happens.
 */
export function CheckpointPanel({ store, currentFiles, busy, onRollback, onRestoreFile, onToggleStable }: CheckpointPanelProps) {
  const [open, setOpen] = useState<boolean>(false);
  const [expandedSeq, setExpandedSeq] = useState<number | null>(null);
  const [compareSel, setCompareSel] = useState<number[]>([]);

  const checkpoints = useMemo(() => (store ? [...store.checkpoints].reverse() : []), [store]);
  const stable = store ? latestStable(store) : null;

  /** Files a rollback to the expanded checkpoint would change (current → checkpoint). */
  const expandedPreview = useMemo(() => {
    if (!store || expandedSeq === null) return null;
    const files = reconstructFiles(store, expandedSeq);
    if (!files) return { broken: true as const, changes: [], files: [] };
    return { broken: false as const, changes: compareFileSets(currentFiles, files), files };
  }, [store, expandedSeq, currentFiles]);

  const compareResult = useMemo(() => {
    if (!store || compareSel.length !== 2) return null;
    const [a, b] = [...compareSel].sort((x, y) => x - y);
    const fa = reconstructFiles(store, a);
    const fb = reconstructFiles(store, b);
    if (!fa || !fb) return { a, b, broken: true as const, changes: [] };
    return { a, b, broken: false as const, changes: compareFileSets(fa, fb) };
  }, [store, compareSel]);

  const toggleCompare = (seq: number) => {
    setCompareSel((sel) => (sel.includes(seq) ? sel.filter((s) => s !== seq) : [...sel.slice(-1), seq]));
  };

  return (
    <div className="border-b border-border bg-card/40">
      <button
        onClick={() => setOpen((o) => !o)}
        className="flex w-full items-center gap-2 px-3 py-2 text-left transition-colors hover:bg-card/80"
      >
        <FileClock className={cn("h-3.5 w-3.5", checkpoints.length > 0 ? "text-teal-400" : "text-muted-foreground")} />
        <span className="text-[10.5px] font-semibold uppercase tracking-wider text-muted-foreground">Checkpoints</span>
        {checkpoints.length > 0 && (
          <span className="rounded-md bg-teal-500/15 px-1.5 py-0.5 text-[9.5px] font-semibold text-teal-300">
            {checkpoints.length}
          </span>
        )}
        {stable && (
          <span className="flex items-center gap-0.5 rounded-md bg-yellow-500/15 px-1.5 py-0.5 text-[9.5px] font-semibold text-yellow-300">
            <Star className="h-2.5 w-2.5 fill-current" /> stable #{stable.seq}
          </span>
        )}
        <span className="ml-auto text-[10px] text-muted-foreground">{open ? "▾" : "▸"}</span>
      </button>

      {open && (
        <div className="space-y-2 px-3 pb-3">
          {checkpoints.length === 0 ? (
            <p className="rounded-lg border border-dashed border-border p-2 text-[11px] leading-relaxed text-muted-foreground">
              Empty — a checkpoint is taken automatically before every build and after every successful one (stored as
              diffs, not full copies).
            </p>
          ) : (
            <>
              {compareResult && (
                <div className="space-y-1 rounded-lg border border-sky-500/40 bg-sky-500/5 p-2">
                  <div className="flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wider text-sky-300">
                    <ArrowLeftRight className="h-3 w-3" /> #{compareResult.a} → #{compareResult.b}
                    <button onClick={() => setCompareSel([])} className="ml-auto text-muted-foreground hover:text-foreground">
                      clear
                    </button>
                  </div>
                  {compareResult.broken ? (
                    <p className="text-[11px] text-rose-300">One of these checkpoints could not be reconstructed.</p>
                  ) : compareResult.changes.length === 0 ? (
                    <p className="text-[11px] text-muted-foreground">Identical file sets — nothing changed between them.</p>
                  ) : (
                    <div className="max-h-24 space-y-0.5 overflow-y-auto">
                      {compareResult.changes.map((c) => (
                        <div key={c.path} className="flex items-center gap-1.5 font-mono text-[10.5px]">
                          <span className={cn("shrink-0 uppercase", c.status === "added" ? "text-emerald-300" : c.status === "removed" ? "text-rose-300" : "text-amber-300")}>
                            {c.status[0]}
                          </span>
                          <span className="min-w-0 flex-1 truncate">{c.path}</span>
                          <span className="shrink-0 text-emerald-400">+{c.addedLines}</span>
                          <span className="shrink-0 text-rose-400">−{c.removedLines}</span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              <div className="max-h-64 space-y-1 overflow-y-auto">
                {checkpoints.map((cp) => {
                  const meta = KIND_META[cp.kind];
                  const expanded = expandedSeq === cp.seq;
                  return (
                    <div key={cp.id} className={cn("rounded-lg border", expanded ? "border-teal-500/40 bg-teal-500/5" : "border-border bg-background/60")}>
                      <div className="flex items-center gap-1.5 px-2 py-1">
                        <button
                          onClick={() => setExpandedSeq(expanded ? null : cp.seq)}
                          className="flex min-w-0 flex-1 items-center gap-1.5 text-left"
                          title={cp.prompt ?? cp.label}
                        >
                          <span className="shrink-0 font-mono text-[9.5px] text-muted-foreground">#{cp.seq}</span>
                          <span className={cn("shrink-0 rounded px-1 py-0.5 text-[8.5px] font-bold", meta.cls)}>{meta.label}</span>
                          <span className="min-w-0 flex-1 truncate text-[11px]">{cp.label}</span>
                          <span className="shrink-0 text-[9.5px] text-muted-foreground">{timeLabel(cp.createdAt)}</span>
                        </button>
                        <button
                          onClick={() => onToggleStable(cp.seq)}
                          title={cp.stable ? "Remove stable label" : "Label as stable — the latest stable checkpoint is never deleted by pruning"}
                          className={cn("shrink-0 p-0.5", cp.stable ? "text-yellow-300" : "text-muted-foreground/50 hover:text-yellow-300")}
                        >
                          <Star className={cn("h-3.5 w-3.5", cp.stable && "fill-current")} />
                        </button>
                        <button
                          onClick={() => toggleCompare(cp.seq)}
                          title="Select for compare (pick two)"
                          className={cn("shrink-0 p-0.5", compareSel.includes(cp.seq) ? "text-sky-300" : "text-muted-foreground/50 hover:text-sky-300")}
                        >
                          <ArrowLeftRight className="h-3.5 w-3.5" />
                        </button>
                      </div>

                      {expanded && (
                        <div className="space-y-1.5 border-t border-border/60 px-2 py-1.5">
                          <div className="flex flex-wrap gap-x-3 gap-y-0.5 font-mono text-[9.5px] text-muted-foreground">
                            {cp.buildId && <span>build {cp.buildId}</span>}
                            {cp.provider && <span>provider {cp.provider}</span>}
                            {typeof cp.memoryVersion === "number" && <span>memory v{cp.memoryVersion}</span>}
                            <span>{cp.base === "keyframe" ? "full snapshot" : "diff vs previous"}</span>
                            <span>{cp.fileCount} file(s)</span>
                          </div>
                          {cp.testResult && (
                            <p className="text-[10px] leading-relaxed text-muted-foreground">test: {cp.testResult}</p>
                          )}
                          {expandedPreview?.broken ? (
                            <p className="text-[11px] text-rose-300">
                              ⚠ This checkpoint cannot be reconstructed (corrupt diff chain) — rollback is disabled for it.
                            </p>
                          ) : expandedPreview && expandedPreview.changes.length === 0 ? (
                            <p className="text-[11px] text-muted-foreground">Identical to the current files — a rollback would change nothing.</p>
                          ) : (
                            expandedPreview && (
                              <div className="max-h-28 space-y-0.5 overflow-y-auto">
                                <div className="text-[9.5px] font-semibold uppercase tracking-wider text-muted-foreground">
                                  Rolling back would change:
                                </div>
                                {expandedPreview.changes.map((c) => (
                                  <div key={c.path} className="flex items-center gap-1.5 font-mono text-[10.5px]">
                                    <span className={cn("shrink-0 uppercase", c.status === "added" ? "text-emerald-300" : c.status === "removed" ? "text-rose-300" : "text-amber-300")}>
                                      {c.status[0]}
                                    </span>
                                    <span className="min-w-0 flex-1 truncate" title={c.path}>{c.path}</span>
                                    <span className="shrink-0 text-emerald-400">+{c.addedLines}</span>
                                    <span className="shrink-0 text-rose-400">−{c.removedLines}</span>
                                    {c.status !== "removed" && (
                                      <button
                                        onClick={() => onRestoreFile(cp.seq, c.path)}
                                        disabled={busy}
                                        title={busy ? "Blocked while a build is running" : `Restore ONLY this file from #${cp.seq}`}
                                        className="shrink-0 rounded border border-border px-1 py-0.5 text-[9px] font-semibold text-foreground disabled:opacity-40"
                                      >
                                        <Undo2 className="inline h-2.5 w-2.5" /> file
                                      </button>
                                    )}
                                  </div>
                                ))}
                              </div>
                            )
                          )}
                          <button
                            onClick={() => onRollback(cp.seq)}
                            disabled={busy || expandedPreview?.broken}
                            title={busy ? "Blocked while a build is running" : "Roll the whole project back to this checkpoint (asks for confirmation)"}
                            className="flex items-center gap-1 rounded-lg border border-amber-500/40 bg-amber-500/10 px-2 py-1 text-[10.5px] font-semibold text-amber-300 disabled:opacity-40"
                          >
                            <RotateCcw className="h-3 w-3" /> Roll back to #{cp.seq}
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
}
