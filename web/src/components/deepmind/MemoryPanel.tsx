import {
  Brain,
  Check,
  History,
  Lock,
  LockOpen,
  Pencil,
  Plus,
  RotateCcw,
  Sparkles,
  Trash2,
  TriangleAlert,
  X,
} from "lucide-react";
import { useState } from "react";

import type { MemorySection, ProjectMemory } from "@/lib/projectMemory";
import {
  MEMORY_SECTIONS,
  SECTION_LABELS,
  addManualEntry,
  removeEntry,
  resolveMemoryConflict,
  rollbackMemoryTo,
  toggleEntryLock,
  updateEntryText,
} from "@/lib/projectMemory";
import { cn } from "@/lib/utils";

interface MemoryPanelProps {
  memory: ProjectMemory | null;
  onMutate: (fn: (m: ProjectMemory) => ProjectMemory) => void;
  /** Manual AI summarization — the ONLY non-deterministic memory path. */
  onAiSummarize: () => void;
  aiBusy: boolean;
  /** A build/chat owns the workspace — rollback is blocked meanwhile. */
  busy: boolean;
}

/**
 * Project Memory sidebar panel (Phase 2 — additive, same compact style as the
 * Prompt Queue panel). Entries grouped by section with lock/edit/delete,
 * pending locked-entry conflicts, version history with rollback, and the
 * manual AI-summarize button.
 */
export function MemoryPanel({ memory, onMutate, onAiSummarize, aiBusy, busy }: MemoryPanelProps) {
  const [open, setOpen] = useState<boolean>(false);
  const [showVersions, setShowVersions] = useState<boolean>(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editText, setEditText] = useState<string>("");
  const [adding, setAdding] = useState<boolean>(false);
  const [draftSection, setDraftSection] = useState<MemorySection>("constraints");
  const [draftText, setDraftText] = useState<string>("");

  const entries = memory?.entries ?? [];
  const conflicts = memory?.conflicts ?? [];
  const history = memory?.history ?? [];

  const saveEdit = () => {
    if (!editingId) return;
    const id = editingId;
    const text = editText;
    onMutate((m) => updateEntryText(m, id, text));
    setEditingId(null);
  };

  const submitDraft = () => {
    const text = draftText.trim();
    if (!text) return;
    onMutate((m) => addManualEntry(m, draftSection, text));
    setDraftText("");
    setAdding(false);
  };

  return (
    <div className="border-b border-border bg-card/40">
      <button
        onClick={() => setOpen((o) => !o)}
        className="flex w-full items-center gap-2 px-3 py-2 text-left transition-colors hover:bg-card/80"
      >
        <Brain className={cn("h-3.5 w-3.5", entries.length > 0 ? "text-violet-400" : "text-muted-foreground")} />
        <span className="text-[10.5px] font-semibold uppercase tracking-wider text-muted-foreground">
          Project Memory
        </span>
        {entries.length > 0 && (
          <span className="rounded-md bg-violet-500/15 px-1.5 py-0.5 text-[9.5px] font-semibold text-violet-300">
            {entries.length} fact{entries.length === 1 ? "" : "s"} · v{memory?.version ?? 0}
          </span>
        )}
        {conflicts.length > 0 && (
          <span className="flex items-center gap-1 rounded-md bg-amber-500/15 px-1.5 py-0.5 text-[9.5px] font-semibold text-amber-300">
            <TriangleAlert className="h-3 w-3" /> {conflicts.length} conflict{conflicts.length === 1 ? "" : "s"}
          </span>
        )}
        <span className="ml-auto text-[10px] text-muted-foreground">{open ? "▾" : "▸"}</span>
      </button>

      {open && (
        <div className="space-y-2 px-3 pb-3">
          {/* Pending conflicts with LOCKED entries — explicit resolution only */}
          {conflicts.map((c) => (
            <div key={c.id} className="space-y-1 rounded-lg border border-amber-500/40 bg-amber-500/5 p-2">
              <div className="flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wider text-amber-300">
                <TriangleAlert className="h-3 w-3" /> Locked entry contradiction · {SECTION_LABELS[c.section]}
              </div>
              <div className="text-[11px] leading-relaxed">
                <div className="text-muted-foreground">
                  Locked: <span className="text-foreground/90">{c.existingText}</span>
                </div>
                <div className="text-muted-foreground">
                  New build says: <span className="text-amber-200">{c.incomingText}</span>
                </div>
                <div className="mt-0.5 font-mono text-[9.5px] text-muted-foreground/70">source: build {c.source.buildId}</div>
              </div>
              <div className="flex gap-1.5">
                <button
                  onClick={() => onMutate((m) => resolveMemoryConflict(m, c.id, "keep"))}
                  className="flex items-center gap-1 rounded-lg border border-border bg-background px-2 py-1 text-[10.5px] font-semibold text-foreground"
                >
                  <Lock className="h-3 w-3" /> Keep locked
                </button>
                <button
                  onClick={() => onMutate((m) => resolveMemoryConflict(m, c.id, "overwrite"))}
                  className="flex items-center gap-1 rounded-lg border border-amber-500/40 bg-amber-500/10 px-2 py-1 text-[10.5px] font-semibold text-amber-300"
                >
                  <Check className="h-3 w-3" /> Overwrite
                </button>
              </div>
            </div>
          ))}

          {/* Actions row */}
          <div className="flex flex-wrap gap-1.5">
            <button
              onClick={onAiSummarize}
              disabled={aiBusy}
              title="Manual AI summarization — asks a free model for new durable facts; locked entries stay protected. Never runs automatically."
              className="flex items-center gap-1 rounded-lg border border-violet-500/40 bg-violet-500/10 px-2 py-1 text-[11px] font-semibold text-violet-300 disabled:opacity-40"
            >
              <Sparkles className={cn("h-3 w-3", aiBusy && "animate-pulse")} /> {aiBusy ? "Summarizing…" : "AI summarize"}
            </button>
            <button
              onClick={() => setAdding((a) => !a)}
              className="flex items-center gap-1 rounded-lg border border-border bg-background px-2 py-1 text-[11px] font-semibold text-foreground"
            >
              <Plus className="h-3 w-3" /> Add fact
            </button>
            {history.length > 0 && (
              <button
                onClick={() => setShowVersions((v) => !v)}
                className="flex items-center gap-1 rounded-lg border border-border bg-background px-2 py-1 text-[11px] font-semibold text-foreground"
              >
                <History className="h-3 w-3" /> {history.length} version{history.length === 1 ? "" : "s"}
              </button>
            )}
          </div>

          {/* Manual add */}
          {adding && (
            <div className="flex gap-1.5">
              <select
                value={draftSection}
                onChange={(e) => setDraftSection(e.target.value as MemorySection)}
                className="h-8 shrink-0 rounded-lg border border-border bg-background px-1.5 text-[11px] outline-none"
              >
                {MEMORY_SECTIONS.map((s) => (
                  <option key={s} value={s}>
                    {SECTION_LABELS[s]}
                  </option>
                ))}
              </select>
              <input
                value={draftText}
                onChange={(e) => setDraftText(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") submitDraft();
                }}
                placeholder="Durable fact about this project…"
                className="h-8 min-w-0 flex-1 rounded-lg border border-border bg-background px-2.5 text-[12px] outline-none placeholder:text-muted-foreground/60 focus:border-violet-500/50"
              />
              <button
                onClick={submitDraft}
                disabled={!draftText.trim()}
                title="Add"
                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-violet-500/40 bg-violet-500/10 text-violet-300 disabled:opacity-40"
              >
                <Plus className="h-4 w-4" />
              </button>
            </div>
          )}

          {/* Version history + rollback */}
          {showVersions && history.length > 0 && (
            <div className="max-h-40 space-y-1 overflow-y-auto rounded-lg border border-border bg-background/60 p-1.5">
              {[...history].reverse().map((v) => (
                <div key={v.version} className="flex items-center gap-1.5 rounded-md px-1.5 py-1 text-[10.5px] hover:bg-card">
                  <span className="shrink-0 font-mono text-muted-foreground">v{v.version}</span>
                  <span className="min-w-0 flex-1 truncate text-foreground/80" title={v.label}>
                    {v.label}
                  </span>
                  <span className="shrink-0 text-muted-foreground">{v.entries.length} facts</span>
                  <button
                    onClick={() => {
                      if (busy) return;
                      onMutate((m) => rollbackMemoryTo(m, v.version));
                      setShowVersions(false);
                    }}
                    disabled={busy}
                    title={busy ? "Blocked while a build is running" : `Roll memory back to v${v.version} (creates a NEW version — history is kept)`}
                    className="flex shrink-0 items-center gap-1 rounded-md border border-border px-1.5 py-0.5 font-semibold text-foreground disabled:opacity-40"
                  >
                    <RotateCcw className="h-3 w-3" /> Roll back
                  </button>
                </div>
              ))}
            </div>
          )}

          {/* Entries grouped by section */}
          {entries.length === 0 ? (
            <p className="rounded-lg border border-dashed border-border p-2 text-[11px] leading-relaxed text-muted-foreground">
              Empty — memory fills automatically after each successful committed build (deterministic, no AI call). Failed
              builds never touch it.
            </p>
          ) : (
            <div className="max-h-64 space-y-1.5 overflow-y-auto">
              {MEMORY_SECTIONS.map((section) => {
                const list = entries.filter((e) => e.section === section);
                if (list.length === 0) return null;
                return (
                  <div key={section}>
                    <div className="px-0.5 pb-0.5 text-[9.5px] font-semibold uppercase tracking-wider text-muted-foreground">
                      {SECTION_LABELS[section]} · {list.length}
                    </div>
                    <div className="space-y-1">
                      {list.map((entry) => (
                        <div
                          key={entry.id}
                          className={cn(
                            "group flex items-start gap-1.5 rounded-lg border px-2 py-1",
                            entry.locked ? "border-violet-500/40 bg-violet-500/5" : "border-border bg-background/60",
                          )}
                        >
                          {editingId === entry.id ? (
                            <>
                              <input
                                value={editText}
                                onChange={(e) => setEditText(e.target.value)}
                                onKeyDown={(e) => {
                                  if (e.key === "Enter") saveEdit();
                                  if (e.key === "Escape") setEditingId(null);
                                }}
                                autoFocus
                                className="h-6 min-w-0 flex-1 rounded-md border border-violet-500/50 bg-background px-1.5 text-[11px] outline-none"
                              />
                              <button onClick={saveEdit} title="Save" className="shrink-0 p-0.5 text-emerald-300">
                                <Check className="h-3.5 w-3.5" />
                              </button>
                              <button onClick={() => setEditingId(null)} title="Cancel" className="shrink-0 p-0.5 text-muted-foreground">
                                <X className="h-3.5 w-3.5" />
                              </button>
                            </>
                          ) : (
                            <>
                              <span
                                className="min-w-0 flex-1 break-words text-[11px] leading-relaxed"
                                title={
                                  entry.source
                                    ? `Source: build ${entry.source.buildId} — "${entry.source.prompt}"${entry.source.files.length > 0 ? ` (${entry.source.files.join(", ")})` : ""}`
                                    : entry.auto
                                      ? "Extracted automatically"
                                      : "Added by you"
                                }
                              >
                                {entry.text}
                              </span>
                              <button
                                onClick={() => onMutate((m) => toggleEntryLock(m, entry.id))}
                                title={entry.locked ? "Unlock — builds may update this again" : "Lock — never silently overwritten; contradictions ask you first"}
                                className={cn("shrink-0 p-0.5", entry.locked ? "text-violet-300" : "text-muted-foreground opacity-0 group-hover:opacity-100")}
                              >
                                {entry.locked ? <Lock className="h-3.5 w-3.5" /> : <LockOpen className="h-3.5 w-3.5" />}
                              </button>
                              <button
                                onClick={() => {
                                  setEditingId(entry.id);
                                  setEditText(entry.text);
                                }}
                                title="Edit"
                                className="shrink-0 p-0.5 text-muted-foreground opacity-0 group-hover:opacity-100"
                              >
                                <Pencil className="h-3.5 w-3.5" />
                              </button>
                              <button
                                onClick={() => {
                                  if (entry.locked && !window.confirm("This entry is LOCKED. Delete it anyway?")) return;
                                  onMutate((m) => removeEntry(m, entry.id, true));
                                }}
                                title="Delete"
                                className="shrink-0 p-0.5 text-muted-foreground opacity-0 hover:text-rose-400 group-hover:opacity-100"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
