import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";

import { bundleFiles, mergeFiles } from "@/lib/bundle";
import { cloudSyncAvailable, deleteCloudProject, fromCloudProject, pullCloudProjects, pushCloudProject } from "@/lib/cloudSync";
import { BLANK_APP_HTML, getTemplate } from "@/lib/templates";
import type { ChatMessage, Project, ProjectFile, Version } from "@/lib/types";

const STORAGE_KEY = "aun.projects.v1";
/** Where a corrupted store is backed up so the persist effect can never destroy the only copy. */
const CORRUPT_BACKUP_KEY = "aun.projects.corrupt.v1";

interface ProjectsContextValue {
  projects: Project[];
  createProject: (opts: { name: string; templateId?: string | null; description?: string }) => Project;
  deleteProject: (id: string) => void;
  updateProject: (id: string, patch: Partial<Omit<Project, "id" | "createdAt">>) => void;
  appendMessage: (projectId: string, message: Omit<ChatMessage, "id" | "createdAt">) => void;
  getProject: (id: string) => Project | undefined;
  /** Merges built files into the project and records a version snapshot */
  commitBuild: (projectId: string, files: ProjectFile[], label: string) => void;
  restoreVersion: (projectId: string, versionId: string) => void;
  /** Creates a project from imported files (e.g. a ZIP) */
  importProject: (name: string, files: ProjectFile[]) => Project;
  /**
   * Cross-device sync adoption: inserts a project from another device, or
   * replaces the local copy when the incoming one is NEWER (same id).
   * Local version history is preserved on replace — the synced source
   * intentionally travels without versions (size). Never downgrades.
   */
  adoptProject: (incoming: Project) => "added" | "updated" | "unchanged";
}

const ProjectsContext = createContext<ProjectsContextValue | null>(null);

function loadProjects(): Project[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as Project[];
    return Array.isArray(parsed) ? parsed : [];
  } catch (err) {
    console.error("[projects] failed to load from storage", err);
    // CRITICAL: the persist effect writes `projects` back on mount. If we return
    // [] after a parse failure WITHOUT backing up, the corrupted-but-recoverable
    // data would be overwritten with an empty array — permanent loss.
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) localStorage.setItem(CORRUPT_BACKUP_KEY, raw.slice(0, 2_000_000));
    } catch {
      // backup best-effort only
    }
    return [];
  }
}

/**
 * Storage pruning for quota recovery — exported for regression tests.
 *
 * ROOT CAUSE of "everything resets on reload": every version snapshot stored
 * BOTH the full bundled HTML and the full file set, up to 20 per project.
 * A few builds push localStorage past its ~5 MB quota; from then on EVERY
 * save throws QuotaExceededError silently and the page reverts to the last
 * state that fit whenever it reloads.
 *
 * Levels (only version snapshots are trimmed — files, messages, briefs and
 * notes are NEVER touched):
 *  0 = as-is · 1 = keep last 8 versions, strip duplicate html where files
 *  exist · 2 = keep last 2 versions · 3 = drop version history entirely.
 */
export function compactProjectsForStorage(projects: Project[], level: number): Project[] {
  if (level <= 0) return projects;
  return projects.map((p) => {
    const versions = p.versions ?? [];
    if (versions.length === 0) return p;
    if (level >= 3) return { ...p, versions: [] };
    const keep = level === 1 ? 8 : 2;
    const kept = versions.slice(-keep).map((v, i, arr) =>
      // html is derivable from files via bundleFiles — strip the duplicate on
      // all but the newest snapshot. Legacy versions WITHOUT files keep their
      // html (it is their only copy of the data).
      v.files && v.files.length > 0 && i < arr.length - 1 ? { ...v, html: "" } : v,
    );
    return { ...p, versions: kept };
  });
}

function makeId(): string {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

export function ProjectsProvider({ children }: { children: React.ReactNode }) {
  const [projects, setProjects] = useState<Project[]>(() => loadProjects());
  // Cross-device sync: merge in whatever the shared cloud store has on mount
  // (this is what makes phone/web/PC show the SAME projects), then keep
  // pulling periodically so a change made elsewhere shows up here too.
  const adoptRef = useRef<(incoming: Project) => "added" | "updated" | "unchanged">(() => "unchanged");

  useEffect(() => {
    if (!cloudSyncAvailable()) return;
    let cancelled = false;
    const pull = async () => {
      const cloudProjects = await pullCloudProjects();
      if (cancelled) return;
      for (const cp of cloudProjects) {
        if (cp.deleted) {
          setProjects((prev) => prev.filter((p) => p.id !== cp.id));
          continue;
        }
        adoptRef.current(fromCloudProject(cp));
      }
    };
    void pull();
    const interval = setInterval(() => void pull(), 30_000);
    return () => {
      cancelled = true;
      clearInterval(interval);
    };
  }, []);

  useEffect(() => {
    // Every local change is pushed to the shared cloud store (debounced
    // per-project) so it is never silently local-only.
    for (const p of projects) pushCloudProject(p);
  }, [projects]);

  useEffect(() => {
    // Quota-safe persistence: if the full store no longer fits (the reload-reset
    // bug), retry with progressively pruned version snapshots so the CORE data
    // (files, chat, briefs) always survives a reload.
    for (let level = 0; level <= 3; level++) {
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(compactProjectsForStorage(projects, level)));
        if (level > 0) {
          console.warn(
            `[projects] storage quota hit — saved with pruning level ${level} (old version snapshots trimmed; project files and chat are fully kept)`,
          );
        }
        return;
      } catch (err) {
        if (level === 3) console.error("[projects] failed to persist even after maximum pruning", err);
      }
    }
  }, [projects]);

  const createProject = useCallback(
    (opts: { name: string; templateId?: string | null; description?: string }): Project => {
      const template = opts.templateId ? getTemplate(opts.templateId) : undefined;
      const now = Date.now();
      const project: Project = {
        id: makeId(),
        name: opts.name,
        description: opts.description ?? template?.tagline ?? "A brand new idea",
        templateId: opts.templateId ?? null,
        files: [{ path: "index.html", content: template?.html ?? BLANK_APP_HTML }],
        messages: template
          ? [
              {
                id: makeId(),
                role: "assistant",
                content: `I loaded the "${template.name}" template. It's running in the preview — tell me what to change or add.`,
                createdAt: now,
              },
            ]
          : [],
        createdAt: now,
        updatedAt: now,
      };
      setProjects((prev) => [project, ...prev]);
      return project;
    },
    [],
  );

  const deleteProject = useCallback((id: string) => {
    setProjects((prev) => prev.filter((p) => p.id !== id));
    deleteCloudProject(id);
  }, []);

  const updateProject = useCallback((id: string, patch: Partial<Omit<Project, "id" | "createdAt">>) => {
    setProjects((prev) => prev.map((p) => (p.id === id ? { ...p, ...patch, updatedAt: Date.now() } : p)));
  }, []);

  const appendMessage = useCallback((projectId: string, message: Omit<ChatMessage, "id" | "createdAt">) => {
    setProjects((prev) =>
      prev.map((p) =>
        p.id === projectId
          ? {
              ...p,
              messages: [...p.messages, { ...message, id: makeId(), createdAt: Date.now() }],
              updatedAt: Date.now(),
            }
          : p,
      ),
    );
  }, []);

  const getProject = useCallback((id: string) => projects.find((p) => p.id === id), [projects]);

  const commitBuild = useCallback((projectId: string, files: ProjectFile[], label: string) => {
    setProjects((prev) =>
      prev.map((p) => {
        if (p.id !== projectId) return p;
        const merged = mergeFiles(p.files, files);
        const version: Version = {
          id: makeId(),
          label: label.slice(0, 120),
          html: bundleFiles(merged),
          files: merged,
          createdAt: Date.now(),
        };
        // Cap at 12 snapshots and strip the duplicate bundled html from all but
        // the newest 3 (it is derivable from files) — this is what kept blowing
        // the localStorage quota and made every reload revert the project.
        const versions = [...(p.versions ?? []), version]
          .slice(-12)
          .map((v, i, arr) => (v.files && v.files.length > 0 && i < arr.length - 3 ? { ...v, html: "" } : v));
        return { ...p, files: merged, versions, updatedAt: Date.now() };
      }),
    );
  }, []);

  const restoreVersion = useCallback((projectId: string, versionId: string) => {
    setProjects((prev) =>
      prev.map((p) => {
        if (p.id !== projectId) return p;
        const version = (p.versions ?? []).find((v) => v.id === versionId);
        if (!version) return p;
        const files: ProjectFile[] = version.files ?? [{ path: "index.html", content: version.html }];
        const restored: Version = {
          id: makeId(),
          label: `Restored: ${version.label}`,
          html: version.html,
          files,
          createdAt: Date.now(),
        };
        return {
          ...p,
          files,
          versions: [...(p.versions ?? []), restored].slice(-20),
          updatedAt: Date.now(),
        };
      }),
    );
  }, []);

  const adoptProject = useCallback((incoming: Project): "added" | "updated" | "unchanged" => {
    let outcome: "added" | "updated" | "unchanged" = "unchanged";
    setProjects((prev) => {
      const existing = prev.find((p) => p.id === incoming.id);
      if (!existing) {
        outcome = "added";
        return [incoming, ...prev];
      }
      if (incoming.updatedAt > existing.updatedAt) {
        outcome = "updated";
        // Keep the local version history — the synced source has none by design.
        return prev.map((p) => (p.id === incoming.id ? { ...incoming, versions: p.versions } : p));
      }
      return prev;
    });
    return outcome;
  }, []);
  adoptRef.current = adoptProject;

  const importProject = useCallback((name: string, files: ProjectFile[]): Project => {
    const now = Date.now();
    const project: Project = {
      id: makeId(),
      name,
      description: "Imported project",
      templateId: null,
      files,
      messages: [
        {
          id: makeId(),
          role: "assistant",
          content: `Imported ${files.length} file(s). The app is running in the preview — tell me what to change.`,
          createdAt: now,
        },
      ],
      versions: [
        { id: makeId(), label: "Imported", html: bundleFiles(files), files, createdAt: now },
      ],
      createdAt: now,
      updatedAt: now,
    };
    setProjects((prev) => [project, ...prev]);
    return project;
  }, []);

  const value = useMemo<ProjectsContextValue>(
    () => ({ projects, createProject, deleteProject, updateProject, appendMessage, getProject, commitBuild, restoreVersion, importProject, adoptProject }),
    [projects, createProject, deleteProject, updateProject, appendMessage, getProject, commitBuild, restoreVersion, importProject, adoptProject],
  );

  return <ProjectsContext.Provider value={value}>{children}</ProjectsContext.Provider>;
}

export function useProjects(): ProjectsContextValue {
  const ctx = useContext(ProjectsContext);
  if (!ctx) throw new Error("useProjects must be used inside ProjectsProvider");
  return ctx;
}
