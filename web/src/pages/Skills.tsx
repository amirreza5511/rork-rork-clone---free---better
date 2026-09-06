import { Copy, Download, Pencil, Plus, Sparkles, Trash2, X } from "lucide-react";
import { useCallback, useState } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import type { Skill } from "@/lib/skills";
import { loadSkills, saveSkills } from "@/lib/skills";
import { cn } from "@/lib/utils";

export default function SkillsPage() {
  const [skills, setSkills] = useState<Skill[]>(() => loadSkills());
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draftName, setDraftName] = useState<string>("");
  const [draftEmoji, setDraftEmoji] = useState<string>("");
  const [draftText, setDraftText] = useState<string>("");

  const persist = useCallback((next: Skill[]) => {
    setSkills(next);
    saveSkills(next);
  }, []);

  const toggle = useCallback(
    (id: string, enabled: boolean) => {
      persist(skills.map((s) => (s.id === id ? { ...s, enabled } : s)));
    },
    [skills, persist],
  );

  const startEdit = useCallback((skill: Skill) => {
    setEditingId(skill.id);
    setDraftName(skill.name);
    setDraftEmoji(skill.emoji);
    setDraftText(skill.instructions);
  }, []);

  const importFromUrl = useCallback(async () => {
    const url = window.prompt(
      "Paste a raw SKILL.md URL (e.g. from github.com/anthropics/skills — open the file, press Raw, copy the URL):",
    );
    if (!url?.trim()) return;
    try {
      const raw = url.trim().replace("github.com", "raw.githubusercontent.com").replace("/blob/", "/");
      const res = await fetch(raw);
      if (!res.ok) throw new Error(`Fetch failed (${res.status}) — is the URL public?`);
      const text = await res.text();
      if (text.trim().startsWith("<")) throw new Error("That URL returned HTML, not markdown — use the Raw file URL");
      const nameMatch = text.match(/^name:\s*(.+)$/m) ?? text.match(/^#\s*(.+)$/m);
      const skill: Skill = {
        id: `skill-${Date.now()}`,
        name: (nameMatch?.[1] ?? "Imported skill").trim().slice(0, 60),
        emoji: "\u{1F4E5}",
        instructions: text.slice(0, 12000),
        enabled: true,
        builtIn: false,
        createdAt: Date.now(),
      };
      persist([skill, ...skills]);
      toast.success(`Skill "${skill.name}" imported & enabled`);
    } catch (err) {
      toast.error((err as Error).message);
    }
  }, [skills, persist]);

  const startNew = useCallback(() => {
    setEditingId("new");
    setDraftName("");
    setDraftEmoji("✨");
    setDraftText("");
  }, []);

  const saveDraft = useCallback(() => {
    if (!draftName.trim() || !draftText.trim()) {
      toast.error("Name and instructions are required");
      return;
    }
    if (editingId === "new") {
      const skill: Skill = {
        id: `skill-${Date.now()}`,
        name: draftName.trim(),
        emoji: draftEmoji.trim() || "✨",
        instructions: draftText.trim(),
        enabled: true,
        builtIn: false,
        createdAt: Date.now(),
      };
      persist([skill, ...skills]);
      toast.success("Skill created & enabled");
    } else {
      persist(
        skills.map((s) =>
          s.id === editingId
            ? { ...s, name: draftName.trim(), emoji: draftEmoji.trim() || s.emoji, instructions: draftText.trim() }
            : s,
        ),
      );
      toast.success("Skill updated");
    }
    setEditingId(null);
  }, [editingId, draftName, draftEmoji, draftText, skills, persist]);

  const duplicate = useCallback(
    (skill: Skill) => {
      const copy: Skill = {
        ...skill,
        id: `skill-${Date.now()}`,
        name: `${skill.name} (copy)`,
        builtIn: false,
        enabled: false,
        createdAt: Date.now(),
      };
      persist([copy, ...skills]);
      toast.success("Skill duplicated — customize it freely");
    },
    [skills, persist],
  );

  const remove = useCallback(
    (skill: Skill) => {
      persist(skills.filter((s) => s.id !== skill.id));
      toast.success(`"${skill.name}" deleted`);
    },
    [skills, persist],
  );

  const activeCount = skills.filter((s) => s.enabled).length;

  return (
    <div className="relative mx-auto max-w-3xl px-6 py-10">
      <div className="grid-horizon pointer-events-none absolute inset-0 -z-10" />
      <div className="mb-1 flex items-center gap-2.5">
        <Sparkles className="h-6 w-6 text-accent" />
        <h1 className="font-display text-2xl font-bold">Skills</h1>
      </div>
      <p className="mb-6 max-w-xl text-sm text-muted-foreground">
        Reusable instruction packs. Enabled skills are injected into every AI build — write once, apply everywhere.
        <span className="ml-1 text-primary">{activeCount} active</span>
      </p>

      <div className="mb-6 flex gap-2">
        <Button onClick={startNew}>
          <Plus className="mr-2 h-4 w-4" /> New Skill
        </Button>
        <Button variant="outline" onClick={() => void importFromUrl()}>
          <Download className="mr-2 h-4 w-4" /> Import SKILL.md from URL
        </Button>
      </div>

      {editingId !== null && (
        <div className="panel-glass animate-fade-up mb-6 rounded-2xl border border-primary/30 p-5">
          <div className="mb-3 flex items-center gap-2">
            <input
              value={draftEmoji}
              onChange={(e) => setDraftEmoji(e.target.value)}
              className="w-14 rounded-xl border border-input bg-card px-2 py-2 text-center text-lg outline-none focus:border-primary/50"
              maxLength={4}
              aria-label="Emoji"
            />
            <input
              value={draftName}
              onChange={(e) => setDraftName(e.target.value)}
              placeholder="Skill name (e.g. Neon Arcade Style)"
              className="flex-1 rounded-xl border border-input bg-card px-3 py-2 text-[14px] font-medium outline-none focus:border-primary/50"
            />
            <button
              onClick={() => setEditingId(null)}
              className="rounded-lg p-2 text-muted-foreground hover:text-foreground"
              aria-label="Cancel"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
          <textarea
            value={draftText}
            onChange={(e) => setDraftText(e.target.value)}
            rows={6}
            placeholder="Instructions the AI must follow on every build… e.g. 'Always use neon green on black, monospace font, CRT scanline overlay effect.'"
            className="mb-3 w-full resize-y rounded-xl border border-input bg-card px-3 py-2.5 text-[13px] leading-relaxed outline-none focus:border-primary/50"
          />
          <Button onClick={saveDraft} size="sm">
            Save Skill
          </Button>
        </div>
      )}

      <div className="space-y-3">
        {skills.map((skill, idx) => (
          <div
            key={skill.id}
            className={cn(
              "panel-glass animate-fade-up rounded-2xl border p-4 transition-colors",
              skill.enabled ? "border-primary/30" : "border-border",
            )}
            style={{ animationDelay: `${idx * 40}ms` }}
          >
            <div className="flex items-center gap-3">
              <span className="text-xl">{skill.emoji}</span>
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2">
                  <span className="text-[14px] font-semibold">{skill.name}</span>
                  {skill.builtIn && (
                    <span className="rounded-md border border-border px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-wider text-muted-foreground">
                      Starter
                    </span>
                  )}
                </div>
                <p className="mt-0.5 line-clamp-2 text-[12px] leading-relaxed text-muted-foreground">
                  {skill.instructions}
                </p>
              </div>
              <button
                onClick={() => duplicate(skill)}
                className="rounded-lg p-2 text-muted-foreground transition-colors hover:text-primary"
                aria-label="Duplicate skill"
              >
                <Copy className="h-3.5 w-3.5" />
              </button>
              <button
                onClick={() => startEdit(skill)}
                className="rounded-lg p-2 text-muted-foreground transition-colors hover:text-primary"
                aria-label="Edit skill"
              >
                <Pencil className="h-3.5 w-3.5" />
              </button>
              {!skill.builtIn && (
                <button
                  onClick={() => remove(skill)}
                  className="rounded-lg p-2 text-muted-foreground transition-colors hover:text-destructive"
                  aria-label="Delete skill"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              )}
              <Switch checked={skill.enabled} onCheckedChange={(v) => toggle(skill.id, v)} />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
