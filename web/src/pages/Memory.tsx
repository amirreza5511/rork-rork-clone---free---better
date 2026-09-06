import { Archive, ArchiveRestore, Bot, Brain, Check, FolderOpen, MessageSquare, Pencil, Plus, RotateCcw, Search, Trash2, User, X } from "lucide-react";
import { useCallback, useMemo, useState } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { useProjects } from "@/store/ProjectsContext";
import type { LearningLogEntry, MemoryCategory, MemoryItem } from "@/lib/memory";
import {
  addMemory,
  confirmMemory,
  deleteMemory,
  isMemoryStale,
  loadLog,
  loadMemories,
  setMemoryArchived,
  undoLearning,
  updateMemory,
} from "@/lib/memory";
import { cn } from "@/lib/utils";

const CATEGORY_STYLES: Record<MemoryCategory, string> = {
  style: "border-cyan-400/30 bg-cyan-400/10 text-cyan-300",
  preference: "border-violet-400/30 bg-violet-400/10 text-violet-300",
  lesson: "border-amber-400/30 bg-amber-400/10 text-amber-300",
  fact: "border-emerald-400/30 bg-emerald-400/10 text-emerald-300",
};

const CATEGORIES: MemoryCategory[] = ["style", "preference", "lesson", "fact"];
type FilterTab = "all" | MemoryCategory | "archived";

export default function MemoryPage() {
  const { projects } = useProjects();
  const [memories, setMemories] = useState<MemoryItem[]>(() => loadMemories());
  const [log, setLog] = useState<LearningLogEntry[]>(() => loadLog());
  const [search, setSearch] = useState<string>("");
  const [filter, setFilter] = useState<FilterTab>("all");

  const totalMessages = useMemo(() => projects.reduce((sum, p) => sum + p.messages.length, 0), [projects]);

  /** Full-history search across every chat message in every project. */
  const searchHits = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (q.length < 2) return [];
    const hits: { project: string; role: string; text: string; ts: number }[] = [];
    for (const p of projects) {
      for (const m of p.messages) {
        if (m.content.toLowerCase().includes(q)) {
          hits.push({ project: p.name, role: m.role, text: m.content.slice(0, 260), ts: m.createdAt });
          if (hits.length >= 40) return hits;
        }
      }
    }
    return hits;
  }, [search, projects]);
  const [adding, setAdding] = useState<boolean>(false);
  const [draftText, setDraftText] = useState<string>("");
  const [draftCategory, setDraftCategory] = useState<MemoryCategory>("preference");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editText, setEditText] = useState<string>("");

  const refresh = useCallback(() => {
    setMemories(loadMemories());
    setLog(loadLog());
  }, []);

  const handleAdd = useCallback(() => {
    if (!draftText.trim()) return;
    addMemory(draftCategory, draftText, false);
    setDraftText("");
    setAdding(false);
    refresh();
    toast.success("Memory saved — every future build will respect it");
  }, [draftText, draftCategory, refresh]);

  const handleDelete = useCallback(
    (id: string) => {
      deleteMemory(id);
      refresh();
      toast.success("Memory forgotten");
    },
    [refresh],
  );

  const handleSaveEdit = useCallback(() => {
    if (editingId && editText.trim()) {
      updateMemory(editingId, editText);
      refresh();
      toast.success("Memory updated");
    }
    setEditingId(null);
  }, [editingId, editText, refresh]);

  const handleConfirm = useCallback(
    (id: string) => {
      confirmMemory(id);
      refresh();
      toast.success("Marked as still true");
    },
    [refresh],
  );

  const handleArchive = useCallback(
    (id: string, archived: boolean) => {
      setMemoryArchived(id, archived);
      refresh();
      toast.success(archived ? "Archived — kept, just hidden from prompts" : "Restored");
    },
    [refresh],
  );

  const now = Date.now();
  const staleCount = useMemo(() => memories.filter((m) => !m.archived && isMemoryStale(m, undefined, now)).length, [memories, now]);
  const visibleMemories = useMemo(() => {
    if (filter === "all") return memories.filter((m) => !m.archived);
    if (filter === "archived") return memories.filter((m) => m.archived);
    return memories.filter((m) => !m.archived && m.category === filter);
  }, [memories, filter]);

  const handleUndo = useCallback(
    (entry: LearningLogEntry) => {
      undoLearning(entry.id);
      refresh();
      toast.success("Self-update undone — those memories are removed");
    },
    [refresh],
  );

  return (
    <div className="relative mx-auto max-w-3xl px-6 py-10">
      <div className="grid-horizon pointer-events-none absolute inset-0 -z-10" />
      <div className="mb-1 flex items-center gap-2.5">
        <Brain className="h-6 w-6 text-primary" />
        <h1 className="font-display text-2xl font-bold">Memory</h1>
      </div>
      <p className="mb-4 max-w-xl text-sm text-muted-foreground">
        Everything Deep Mind knows about you. Memories are injected into every build — the AI adds its own after every
        exchange, and you can add, edit, or delete any of them.
      </p>

      <div className="mb-6 grid grid-cols-3 gap-2">
        {[
          { label: "Memories about you", value: memories.length },
          { label: "Project briefs", value: projects.filter((p) => p.brief).length },
          { label: "Messages remembered", value: totalMessages },
        ].map((stat) => (
          <div key={stat.label} className="panel-glass rounded-2xl border border-border p-3 text-center">
            <div className="font-display text-xl font-bold text-primary">{stat.value}</div>
            <div className="text-[10.5px] text-muted-foreground">{stat.label}</div>
          </div>
        ))}
      </div>

      {staleCount > 0 && (
        <div className="mb-4 rounded-2xl border border-amber-400/35 bg-amber-400/10 p-3 text-[12.5px] leading-relaxed text-amber-200">
          {staleCount} memor{staleCount === 1 ? "y hasn't" : "ies haven't"} been reconfirmed in a while. They're still shown (never silently
          dropped) and marked unconfirmed until you check them — the AI won't treat them as current fact until then.
        </div>
      )}

      <div className="mb-4 flex flex-wrap gap-1.5">
        {(["all", ...CATEGORIES, "archived"] as FilterTab[]).map((f) => (
          <button
            key={f}
            onClick={() => setFilter(f)}
            className={cn(
              "rounded-lg border px-2.5 py-1 text-[11px] font-semibold capitalize transition-colors",
              filter === f ? "border-primary/50 bg-primary/10 text-primary" : "border-border text-muted-foreground",
            )}
          >
            {f}
          </button>
        ))}
      </div>

      <Button onClick={() => setAdding(true)} className="mb-6">
        <Plus className="mr-2 h-4 w-4" /> Teach the AI something
      </Button>

      {adding && (
        <div className="panel-glass animate-fade-up mb-6 rounded-2xl border border-primary/30 p-5">
          <div className="mb-3 flex flex-wrap gap-1.5">
            {CATEGORIES.map((cat) => (
              <button
                key={cat}
                onClick={() => setDraftCategory(cat)}
                className={cn(
                  "rounded-lg border px-2.5 py-1 text-[11px] font-semibold capitalize transition-colors",
                  draftCategory === cat ? CATEGORY_STYLES[cat] : "border-border text-muted-foreground",
                )}
              >
                {cat}
              </button>
            ))}
            <button
              onClick={() => setAdding(false)}
              className="ml-auto rounded-lg p-1.5 text-muted-foreground hover:text-foreground"
              aria-label="Cancel"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
          <textarea
            value={draftText}
            onChange={(e) => setDraftText(e.target.value)}
            rows={2}
            placeholder='e.g. "Always use dark blue as the primary color" or "I prefer Persian UI text"'
            className="mb-3 w-full resize-y rounded-xl border border-input bg-card px-3 py-2.5 text-[13px] outline-none focus:border-primary/50"
          />
          <Button onClick={handleAdd} size="sm" disabled={!draftText.trim()}>
            Remember this
          </Button>
        </div>
      )}

      {/* Memories */}
      <section className="mb-10">
        <h2 className="mb-3 text-[11px] font-semibold uppercase tracking-[0.2em] text-muted-foreground">
          Memories · {visibleMemories.length}
        </h2>
        {visibleMemories.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-border bg-card/40 p-6 text-center text-[13px] text-muted-foreground">
            {filter === "archived" ? "No archived memories." : "Nothing here yet — build a few apps or teach the AI a preference above."}
          </div>
        ) : (
          <div className="space-y-2">
            {visibleMemories.map((memory, idx) => (
              <div
                key={memory.id}
                className="panel-glass animate-fade-up rounded-2xl border border-border p-3.5"
                style={{ animationDelay: `${idx * 30}ms` }}
              >
                {editingId === memory.id ? (
                  <div>
                    <textarea
                      value={editText}
                      onChange={(e) => setEditText(e.target.value)}
                      rows={2}
                      className="mb-2 w-full resize-y rounded-xl border border-input bg-card px-3 py-2 text-[13px] outline-none focus:border-primary/50"
                    />
                    <div className="flex gap-2">
                      <Button size="sm" onClick={handleSaveEdit}>
                        Save
                      </Button>
                      <Button size="sm" variant="ghost" onClick={() => setEditingId(null)}>
                        Cancel
                      </Button>
                    </div>
                  </div>
                ) : (
                  <div className="flex items-start gap-3">
                    <span
                      className={cn(
                        "mt-0.5 rounded-md border px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-wider",
                        CATEGORY_STYLES[memory.category],
                      )}
                    >
                      {memory.category}
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="text-[13px] leading-relaxed">{memory.text}</p>
                      <div className="mt-1 flex flex-wrap items-center gap-2">
                        {!memory.archived && isMemoryStale(memory, undefined, now) && (
                          <span className="rounded-md border border-amber-400/30 bg-amber-400/10 px-1.5 py-0.5 text-[9px] font-bold uppercase text-amber-300">
                            Unconfirmed
                          </span>
                        )}
                        {memory.archived && (
                          <span className="rounded-md border border-border px-1.5 py-0.5 text-[9px] font-bold uppercase text-muted-foreground">
                            Archived
                          </span>
                        )}
                      </div>
                    </div>
                    <span
                      className="flex shrink-0 items-center gap-1 text-[10px] text-muted-foreground"
                      title={memory.auto ? "Learned by the AI" : "Added by you"}
                    >
                      {memory.auto ? <Bot className="h-3 w-3" /> : <User className="h-3 w-3" />}
                    </span>
                    {!memory.archived && isMemoryStale(memory, undefined, now) && (
                      <button
                        onClick={() => handleConfirm(memory.id)}
                        className="rounded-lg p-1.5 text-muted-foreground transition-colors hover:text-emerald-400"
                        aria-label="Confirm still true"
                        title="Still true"
                      >
                        <Check className="h-3.5 w-3.5" />
                      </button>
                    )}
                    <button
                      onClick={() => {
                        setEditingId(memory.id);
                        setEditText(memory.text);
                      }}
                      className="rounded-lg p-1.5 text-muted-foreground transition-colors hover:text-primary"
                      aria-label="Edit memory"
                    >
                      <Pencil className="h-3.5 w-3.5" />
                    </button>
                    <button
                      onClick={() => handleArchive(memory.id, !memory.archived)}
                      className="rounded-lg p-1.5 text-muted-foreground transition-colors hover:text-primary"
                      aria-label={memory.archived ? "Restore memory" : "Archive memory"}
                      title={memory.archived ? "Restore" : "Archive"}
                    >
                      {memory.archived ? <ArchiveRestore className="h-3.5 w-3.5" /> : <Archive className="h-3.5 w-3.5" />}
                    </button>
                    <button
                      onClick={() => handleDelete(memory.id)}
                      className="rounded-lg p-1.5 text-muted-foreground transition-colors hover:text-destructive"
                      aria-label="Delete memory"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Per-project briefs */}
      <section className="mb-10">
        <h2 className="mb-3 flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.2em] text-muted-foreground">
          <FolderOpen className="h-3.5 w-3.5" /> Project briefs · what the AI knows per project
        </h2>
        {projects.filter((p) => p.brief || (p.notes?.length ?? 0) > 0).length === 0 ? (
          <div className="rounded-2xl border border-dashed border-border bg-card/40 p-6 text-center text-[13px] text-muted-foreground">
            After the first build in a project, the AI writes and maintains a running brief of it here.
          </div>
        ) : (
          <div className="space-y-2">
            {projects
              .filter((p) => p.brief || (p.notes?.length ?? 0) > 0)
              .map((p) => (
                <div key={p.id} className="panel-glass rounded-2xl border border-border p-3.5">
                  <div className="mb-1 text-[12.5px] font-semibold">{p.name}</div>
                  {p.brief && <p className="text-[12.5px] leading-relaxed text-foreground/85">{p.brief}</p>}
                  {(p.notes?.length ?? 0) > 0 && (
                    <ul className="mt-1.5 space-y-0.5">
                      {p.notes?.map((n, i) => (
                        <li key={i} className="text-[11.5px] text-muted-foreground">· {n}</li>
                      ))}
                    </ul>
                  )}
                </div>
              ))}
          </div>
        )}
      </section>

      {/* Full conversation history search */}
      <section className="mb-10">
        <h2 className="mb-3 flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.2em] text-muted-foreground">
          <MessageSquare className="h-3.5 w-3.5" /> Conversation history · {totalMessages} messages, all kept forever
        </h2>
        <div className="mb-3 flex items-center gap-2 rounded-xl border border-input bg-card px-3 py-2 focus-within:border-primary/50">
          <Search className="h-3.5 w-3.5 text-muted-foreground" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search everything ever said in any project…"
            className="flex-1 bg-transparent text-[13px] outline-none placeholder:text-muted-foreground"
          />
        </div>
        {search.trim().length >= 2 && (
          <div className="space-y-2">
            {searchHits.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-border bg-card/40 p-4 text-center text-[12.5px] text-muted-foreground">
                No messages match “{search.trim()}”.
              </div>
            ) : (
              searchHits.map((hit, i) => (
                <div key={i} className="panel-glass rounded-2xl border border-border p-3">
                  <div className="mb-1 flex items-center gap-1.5 text-[10.5px] text-muted-foreground">
                    {hit.role === "user" ? <User className="h-3 w-3" /> : <Bot className="h-3 w-3" />}
                    <span className="font-semibold">{hit.project}</span>
                    <span>· {new Date(hit.ts).toLocaleString(undefined, { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" })}</span>
                  </div>
                  <p className="text-[12.5px] leading-relaxed text-foreground/85">{hit.text}</p>
                </div>
              ))
            )}
          </div>
        )}
      </section>

      {/* Learning log */}
      <section>
        <h2 className="mb-3 text-[11px] font-semibold uppercase tracking-[0.2em] text-muted-foreground">
          Learning log · self-updates
        </h2>
        {log.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-border bg-card/40 p-6 text-center text-[13px] text-muted-foreground">
            After each successful build, the AI reflects on what it learned and logs it here.
          </div>
        ) : (
          <div className="space-y-2">
            {log.map((entry) => (
              <div
                key={entry.id}
                className={cn(
                  "panel-glass flex items-center gap-3 rounded-2xl border border-border p-3.5",
                  entry.undone && "opacity-50",
                )}
              >
                <Bot className="h-4 w-4 shrink-0 text-accent" />
                <div className="min-w-0 flex-1">
                  <p className={cn("text-[13px] leading-relaxed", entry.undone && "line-through")}>{entry.summary}</p>
                  <p className="mt-0.5 text-[10.5px] text-muted-foreground">
                    {entry.projectName} ·{" "}
                    {new Date(entry.createdAt).toLocaleString(undefined, {
                      month: "short",
                      day: "numeric",
                      hour: "2-digit",
                      minute: "2-digit",
                    })}
                    {entry.undone && " · undone"}
                  </p>
                </div>
                {!entry.undone && (
                  <button
                    onClick={() => handleUndo(entry)}
                    className="flex items-center gap-1 rounded-lg border border-border px-2 py-1 text-[10.5px] font-medium text-muted-foreground transition-colors hover:border-destructive/50 hover:text-destructive"
                  >
                    <RotateCcw className="h-3 w-3" /> Undo
                  </button>
                )}
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
