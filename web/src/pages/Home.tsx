import { ArrowUp, Clock, Github, ImagePlus, Mic, MicOff, Trash2, Upload, X, Zap } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { toast } from "sonner";

import { NeuralOrb } from "@/components/deepmind/NeuralOrb";
import { TiltCard } from "@/components/deepmind/TiltCard";
import type { ProjectSource } from "@/lib/stateSync";
import { buildProjectSource, fetchSyncIndex, projectSyncAction, pullState, pushState, stateSyncAvailable } from "@/lib/stateSync";
import { TEMPLATES } from "@/lib/templates";
import type { ChatMessage } from "@/lib/types";
import { importProjectZip } from "@/lib/zipio";
import { loadConnections } from "@/lib/connections";
import { cn } from "@/lib/utils";
import { importGist, importRepo } from "@/services/github";
import { useProjects } from "@/store/ProjectsContext";

const IDEA_CHIPS: { label: string; prompt: string }[] = [
  { label: "📝 Todo app", prompt: "Build a beautiful todo app with categories, due dates and local saving" },
  { label: "🚀 Landing page", prompt: "Build a stunning dark landing page for a startup with hero, features and pricing" },
  { label: "🎮 Quiz game", prompt: "Build a fun quiz game with score, timer and animated results" },
  { label: "📊 Dashboard", prompt: "Build an analytics dashboard with charts, stat cards and a data table" },
  { label: "🛍️ Shop", prompt: "Build a small online shop with product grid, cart and checkout form" },
  { label: "⏱️ Habit tracker", prompt: "Build a habit tracker with streaks, weekly view and progress rings" },
];

const PLACEHOLDERS: string[] = [
  "Describe your app idea… e.g. a recipe app with search and favorites",
  "یه اپ بساز… مثلاً یه اپ مدیریت هزینه با نمودار",
  "Build a portfolio site with 3D hero and smooth scroll…",
  "A pomodoro timer with stats and sounds…",
];

interface SpeechRecognitionLike {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  onresult: ((event: { results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }> }) => void) | null;
  onend: (() => void) | null;
  onerror: (() => void) | null;
  start: () => void;
  stop: () => void;
}

function getSpeechRecognition(): (new () => SpeechRecognitionLike) | null {
  const w = window as unknown as {
    SpeechRecognition?: new () => SpeechRecognitionLike;
    webkitSpeechRecognition?: new () => SpeechRecognitionLike;
  };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

async function fileToDataUrl(file: File): Promise<string> {
  const bitmap = await createImageBitmap(file);
  const maxDim = 1024;
  const scale = Math.min(1, maxDim / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas unavailable");
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL("image/jpeg", 0.85);
}

function timeAgo(ts: number): string {
  const diff = Date.now() - ts;
  const mins = Math.floor(diff / 60000);
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours}h ago`;
  return `${Math.floor(hours / 24)}d ago`;
}

/** Derives a short project name from the first prompt. */
function nameFromPrompt(prompt: string): string {
  const cleaned = prompt.replace(/^(build|create|make|بساز|یه|یک)\s+/i, "").trim();
  const words = cleaned.split(/\s+/).slice(0, 4).join(" ");
  return words.length > 2 ? words.charAt(0).toUpperCase() + words.slice(1) : "New App";
}

export default function HomePage() {
  const { projects, createProject, deleteProject, importProject, adoptProject } = useProjects();
  const navigate = useNavigate();
  const zipInputRef = useRef<HTMLInputElement>(null);
  const imageInputRef = useRef<HTMLInputElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);

  const [prompt, setPrompt] = useState<string>("");
  const [images, setImages] = useState<string[]>([]);
  const [recording, setRecording] = useState<boolean>(false);
  const [focused, setFocused] = useState<boolean>(false);
  const [placeholderIdx, setPlaceholderIdx] = useState<number>(0);

  useEffect(() => {
    const t = window.setInterval(() => setPlaceholderIdx((i) => (i + 1) % PLACEHOLDERS.length), 4000);
    return () => window.clearInterval(t);
  }, []);

  /**
   * Cross-device project sync (companion v5 "source" kind) — ONE reconcile
   * pass per Home open: projects that exist on the companion server but not
   * in THIS browser are adopted as full projects (files + chat); local
   * projects the server is missing (or has older) are pushed. Newer-wins per
   * project via `projectSyncAction` — nothing is ever downgraded, adoption is
   * never invisible (toast). Offline / v3-v4 companion → silently browser-only.
   */
  const projectSyncRanRef = useRef<boolean>(false);
  useEffect(() => {
    if (projectSyncRanRef.current || !stateSyncAvailable()) return;
    projectSyncRanRef.current = true;
    void (async () => {
      try {
        const index = await fetchSyncIndex();
        const serverIds = new Set<string>();
        let added = 0;
        let updated = 0;
        for (const entry of index) {
          if (!entry.kinds.includes("source")) continue;
          serverIds.add(entry.id);
          try {
            const env = await pullState<ProjectSource>(entry.id, "source");
            if (!env || env.data.id !== entry.id) continue;
            const local = projects.find((p) => p.id === entry.id);
            const action = projectSyncAction(local?.updatedAt ?? null, env.data.updatedAt);
            if (action === "adopt") {
              const outcome = adoptProject({
                id: env.data.id,
                name: env.data.name,
                description: env.data.description,
                templateId: null,
                files: env.data.files,
                messages: (env.data.messages as ChatMessage[]) ?? [],
                brief: env.data.brief,
                notes: env.data.notes,
                createdAt: env.data.createdAt,
                updatedAt: env.data.updatedAt,
              });
              if (outcome === "added") added += 1;
              else if (outcome === "updated") updated += 1;
            } else if (action === "push" && local) {
              void pushState(local.id, "source", buildProjectSource(local)).catch(() => undefined);
            }
          } catch {
            // one bad project must not stop the rest
          }
        }
        // Local projects the server has never seen — push them so the OTHER device adopts them next open.
        for (const p of projects) {
          if (!serverIds.has(p.id) && p.files.length > 0) {
            void pushState(p.id, "source", buildProjectSource(p)).catch(() => undefined);
          }
        }
        if (added + updated > 0) {
          toast.success(`🔄 Synced from your other device: ${added} new, ${updated} updated project(s)`);
        }
      } catch {
        // companion offline or too old — projects stay browser-only, honestly silent
      }
    })();
  }, [projects, adoptProject]);

  /** Creates a project and hands the first prompt to the workspace, which starts building immediately. */
  const handleStart = useCallback(() => {
    const text = prompt.trim();
    if (!text && images.length === 0) {
      textareaRef.current?.focus();
      return;
    }
    const project = createProject({ name: nameFromPrompt(text || "App from image") });
    try {
      sessionStorage.setItem(
        `aun.autostart.${project.id}`,
        JSON.stringify({ text: text || "Build an app from the attached image.", images }),
      );
    } catch {
      // sessionStorage full/unavailable — fall back to opening the workspace empty
    }
    navigate(`/workspace/${project.id}`);
  }, [prompt, images, createProject, navigate]);

  const handleImages = useCallback(async (files: FileList | null) => {
    if (!files) return;
    try {
      const urls = await Promise.all([...files].slice(0, 3).map((f) => fileToDataUrl(f)));
      setImages((prev) => [...prev, ...urls].slice(0, 3));
    } catch {
      toast.error("Couldn't read that image");
    }
  }, []);

  const toggleVoice = useCallback(() => {
    if (recording) {
      recognitionRef.current?.stop();
      return;
    }
    const SR = getSpeechRecognition();
    if (!SR) {
      toast.error("Voice input isn't supported in this browser");
      return;
    }
    const rec = new SR();
    rec.lang = "fa-IR";
    rec.interimResults = false;
    rec.continuous = false;
    rec.onresult = (event) => {
      const transcript = [...Array(event.results.length).keys()]
        .map((i) => event.results[i][0]?.transcript ?? "")
        .join(" ")
        .trim();
      if (transcript) setPrompt((prev) => (prev ? `${prev} ${transcript}` : transcript));
    };
    rec.onend = () => setRecording(false);
    rec.onerror = () => setRecording(false);
    recognitionRef.current = rec;
    setRecording(true);
    rec.start();
  }, [recording]);

  const handleImportZip = useCallback(
    async (file: File | undefined) => {
      if (!file) return;
      try {
        const files = await importProjectZip(file);
        const name = file.name.replace(/\.zip$/i, "") || "Imported App";
        const project = importProject(name, files);
        toast.success(`Imported ${files.length} file(s)`);
        navigate(`/workspace/${project.id}`);
      } catch (err) {
        console.error("[zip] import failed", err);
        toast.error("Import failed — the ZIP needs at least one HTML file");
      }
    },
    [importProject, navigate],
  );

  const handleImportGitHub = useCallback(async () => {
    const url = window.prompt(
      "Paste a GitHub repo URL (github.com/owner/repo) or a gist URL — public works without a token:",
    );
    if (!url?.trim()) return;
    const token = loadConnections().githubToken || undefined;
    const toastId = toast.loading("Importing from GitHub…");
    try {
      if (/gist\.github\.com|^[a-f0-9]{8,}$/i.test(url.trim())) {
        const files = await importGist(url, token);
        const project = importProject("Imported Gist", files);
        toast.success(`Imported ${files.length} file(s) from gist`, { id: toastId });
        navigate(`/workspace/${project.id}`);
      } else {
        const { files, repoName, skipped } = await importRepo(url, token);
        const project = importProject(repoName, files);
        toast.success(
          `Imported ${files.length} file(s) from ${repoName}${skipped > 0 ? ` (${skipped} binary/large files skipped)` : ""} — ask the AI to explain or improve it`,
          { id: toastId, duration: 8000 },
        );
        navigate(`/workspace/${project.id}`);
      }
    } catch (err) {
      console.error("[github] import failed", err);
      toast.error((err as Error).message, { id: toastId });
    }
  }, [importProject, navigate]);

  const handleTemplate = useCallback(
    (templateId: string, name: string) => {
      const project = createProject({ name, templateId });
      navigate(`/workspace/${project.id}`);
    },
    [createProject, navigate],
  );

  const recent = [...projects].sort((a, b) => b.updatedAt - a.updatedAt).slice(0, 8);

  return (
    <div className="relative min-h-full">
      <div className="grid-horizon pointer-events-none absolute inset-x-0 top-0 h-[520px]" />

      {/* Chat-first hero */}
      <section className="relative mx-auto flex max-w-3xl flex-col items-center px-6 pt-8 md:pt-12">
        <div className="pointer-events-none relative h-[240px] w-full max-w-2xl md:h-[300px]">
          <NeuralOrb className="absolute inset-0" />
        </div>
        <h1 className="animate-fade-up text-center font-display text-3xl font-bold tracking-wide text-glow-cyan md:text-5xl">
          What do you want to build?
        </h1>
        <p className="mt-2 animate-fade-up text-center text-sm text-muted-foreground md:text-base" style={{ animationDelay: "80ms" }}>
          AUN Deep Mind — describe it, press Enter, watch it exist.
        </p>

        {/* The chat box */}
        <div
          className={cn(
            "mt-7 w-full animate-fade-up rounded-3xl p-[1.5px] transition-shadow duration-300",
            "bg-gradient-to-r from-cyan-400/60 via-violet-500/60 to-cyan-400/60",
            focused ? "shadow-[0_0_60px_hsl(187_100%_55%/0.28)]" : "shadow-[0_0_30px_hsl(187_100%_55%/0.12)]",
          )}
          style={{ animationDelay: "140ms" }}
        >
          <div className="rounded-3xl bg-card/95 p-3 backdrop-blur">
            {images.length > 0 && (
              <div className="mb-2 flex gap-2 px-1">
                {images.map((src, i) => (
                  <div key={i} className="relative">
                    <img src={src} alt="" className="h-14 w-14 rounded-lg object-cover" />
                    <button
                      onClick={() => setImages((prev) => prev.filter((_, j) => j !== i))}
                      className="absolute -right-1.5 -top-1.5 rounded-full bg-background p-0.5 text-muted-foreground hover:text-destructive"
                      aria-label="Remove image"
                    >
                      <X className="h-3 w-3" />
                    </button>
                  </div>
                ))}
              </div>
            )}
            <textarea
              ref={textareaRef}
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              onFocus={() => setFocused(true)}
              onBlur={() => setFocused(false)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  handleStart();
                }
              }}
              rows={3}
              placeholder={PLACEHOLDERS[placeholderIdx]}
              className="w-full resize-none bg-transparent px-2 pt-1 text-[15px] leading-relaxed outline-none placeholder:text-muted-foreground/60"
            />
            <div className="flex items-center gap-1.5 px-1 pt-1">
              <input
                ref={imageInputRef}
                type="file"
                accept="image/*"
                multiple
                className="hidden"
                onChange={(e) => {
                  void handleImages(e.target.files);
                  e.target.value = "";
                }}
              />
              <button
                onClick={() => imageInputRef.current?.click()}
                className="rounded-xl p-2 text-muted-foreground transition-colors hover:bg-secondary hover:text-primary"
                aria-label="Attach image"
              >
                <ImagePlus className="h-4.5 w-4.5" />
              </button>
              <button
                onClick={toggleVoice}
                className={cn(
                  "rounded-xl p-2 transition-colors",
                  recording
                    ? "animate-pulse bg-destructive/15 text-destructive"
                    : "text-muted-foreground hover:bg-secondary hover:text-primary",
                )}
                aria-label="Voice input"
              >
                {recording ? <MicOff className="h-4.5 w-4.5" /> : <Mic className="h-4.5 w-4.5" />}
              </button>
              <div className="flex-1" />
              <button
                onClick={handleStart}
                disabled={!prompt.trim() && images.length === 0}
                className={cn(
                  "flex h-10 w-10 items-center justify-center rounded-2xl bg-gradient-to-br from-cyan-400 to-violet-500 text-background transition-all",
                  "hover:scale-105 active:scale-95 disabled:opacity-35 disabled:hover:scale-100",
                  (prompt.trim() || images.length > 0) && "shadow-[0_0_20px_hsl(187_100%_55%/0.45)]",
                )}
                aria-label="Start building"
              >
                <ArrowUp className="h-5 w-5" />
              </button>
            </div>
          </div>
        </div>

        {/* Idea chips */}
        <div className="mt-4 flex flex-wrap justify-center gap-2 animate-fade-up" style={{ animationDelay: "220ms" }}>
          {IDEA_CHIPS.map((chip) => (
            <button
              key={chip.label}
              onClick={() => {
                setPrompt(chip.prompt);
                textareaRef.current?.focus();
              }}
              className="rounded-full border border-border bg-card/60 px-3.5 py-1.5 text-[12px] font-medium text-muted-foreground transition-all hover:-translate-y-0.5 hover:border-primary/40 hover:text-primary"
            >
              {chip.label}
            </button>
          ))}
        </div>

        {/* Import row */}
        <input
          ref={zipInputRef}
          type="file"
          accept=".zip"
          className="hidden"
          onChange={(e) => {
            void handleImportZip(e.target.files?.[0]);
            e.target.value = "";
          }}
        />
        <div className="mt-5 flex items-center gap-1 text-muted-foreground/80">
          <button
            onClick={() => zipInputRef.current?.click()}
            className="flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-[12px] font-medium transition-colors hover:text-primary"
          >
            <Upload className="h-3.5 w-3.5" /> Import ZIP
          </button>
          <span className="text-muted-foreground/40">·</span>
          <button
            onClick={() => void handleImportGitHub()}
            className="flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-[12px] font-medium transition-colors hover:text-primary"
          >
            <Github className="h-3.5 w-3.5" /> Import from GitHub
          </button>
        </div>
      </section>

      {/* Recent projects strip */}
      {recent.length > 0 && (
        <section className="mx-auto max-w-6xl px-6 pt-12">
          <div className="mb-3 flex items-center gap-2">
            <Clock className="h-4 w-4 text-primary" />
            <h2 className="text-sm font-semibold uppercase tracking-[0.18em] text-muted-foreground">
              Your Projects
            </h2>
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {recent.map((project, i) => (
              <TiltCard
                key={project.id}
                onClick={() => navigate(`/workspace/${project.id}`)}
                className="animate-fade-up rounded-2xl"
                intensity={8}
              >
                <div
                  className="panel-glass group rounded-2xl border border-border p-4 transition-colors hover:border-primary/40"
                  style={{ animationDelay: `${i * 50}ms` }}
                >
                  <div className="flex items-start justify-between">
                    <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-gradient-to-br from-cyan-400/20 to-violet-500/20 text-primary">
                      <Zap className="h-4 w-4" />
                    </div>
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        deleteProject(project.id);
                      }}
                      className="rounded-lg p-1.5 text-muted-foreground/50 opacity-0 transition-all hover:bg-destructive/15 hover:text-destructive group-hover:opacity-100"
                      aria-label={`Delete ${project.name}`}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                  <div className="mt-2 truncate text-[14px] font-semibold">{project.name}</div>
                  <div className="mt-1 text-[11px] text-muted-foreground/60">Edited {timeAgo(project.updatedAt)}</div>
                </div>
              </TiltCard>
            ))}
          </div>
        </section>
      )}

      {/* Template gallery */}
      <section className="mx-auto max-w-6xl px-6 pb-20 pt-12">
        <div className="mb-4 flex items-center gap-2">
          <Zap className="h-4 w-4 text-accent" />
          <h2 className="text-sm font-semibold uppercase tracking-[0.18em] text-muted-foreground">
            Start from a template
          </h2>
        </div>
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-6">
          {TEMPLATES.map((template, i) => (
            <TiltCard
              key={template.id}
              onClick={() => handleTemplate(template.id, template.name)}
              className="animate-fade-up rounded-2xl"
              intensity={10}
            >
              <div
                className={`flex h-full flex-col items-center gap-2 rounded-2xl border border-border bg-gradient-to-br ${template.gradient} px-3 py-6 text-center transition-colors hover:border-primary/50`}
                style={{ animationDelay: `${i * 50}ms` }}
              >
                <span className="text-3xl">{template.emoji}</span>
                <span className="text-[13px] font-semibold">{template.name}</span>
                <span className="text-[10.5px] leading-snug text-muted-foreground">{template.tagline}</span>
              </div>
            </TiltCard>
          ))}
        </div>
      </section>
    </div>
  );
}
