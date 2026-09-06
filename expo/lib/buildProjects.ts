import AsyncStorage from "@react-native-async-storage/async-storage";

import { cloudSyncAvailable, deleteCloudProject, fromCloudProject, pullCloudProjects, pushCloudProject } from "@/lib/cloudSync";

/** A single phone-native build project: its own files, chat history, and preview. */
export interface ProjectFile {
  path: string;
  content: string;
}

export interface ChatMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  createdAt: number;
}

export interface BuildProject {
  id: string;
  name: string;
  files: ProjectFile[];
  messages: ChatMessage[];
  createdAt: number;
  updatedAt: number;
  /** Set while a build/chat request is in flight — survives navigation, shown on refresh. */
  pendingPrompt?: string;
  /**
   * Phase 19: last known progress stage, persisted at each meaningful step so an
   * interruption (app killed, refresh) can honestly report exactly where work
   * stopped instead of silently losing track. "idle" = nothing in flight.
   */
  lastStage?: "thinking" | "writing" | "checking" | "debugging" | "idle";
  /** Phase 19: which bounded auto-debug round (Phase 18) was in flight, if any. */
  debugRoundInFlight?: number;
}

const INDEX_KEY = "aun.build.projects.index.v1";

/**
 * Real cross-device sync: pulls the shared cloud store (same one the web app
 * writes to) and merges it into local storage BEFORE listing, last-write-wins
 * by updatedAt, so a project created/edited on PC shows up here too — not
 * just whatever this phone happened to save locally.
 */
export async function listProjects(): Promise<BuildProject[]> {
  try {
    if (cloudSyncAvailable()) {
      const cloudProjects = await pullCloudProjects();
      for (const cp of cloudProjects) {
        if (cp.deleted) {
          await AsyncStorage.removeItem(`aun.build.project.${cp.id}`);
          continue;
        }
        const local = await loadProject(cp.id);
        if (!local || cp.updatedAt > local.updatedAt) {
          await saveProjectLocal(fromCloudProject(cp));
        }
      }
    }
    const raw = await AsyncStorage.getItem(INDEX_KEY);
    if (!raw) return [];
    const ids = JSON.parse(raw) as string[];
    const projects = await Promise.all(ids.map((id) => loadProject(id)));
    return projects.filter((p): p is BuildProject => p !== null).sort((a, b) => b.updatedAt - a.updatedAt);
  } catch (err) {
    console.log("[buildProjects] list failed", err);
    return [];
  }
}

export async function loadProject(id: string): Promise<BuildProject | null> {
  try {
    const raw = await AsyncStorage.getItem(`aun.build.project.${id}`);
    if (!raw) return null;
    return JSON.parse(raw) as BuildProject;
  } catch (err) {
    console.log("[buildProjects] load failed", err);
    return null;
  }
}

/** Local-only write, no cloud push (used internally when adopting an incoming cloud row). */
async function saveProjectLocal(project: BuildProject): Promise<void> {
  await AsyncStorage.setItem(`aun.build.project.${project.id}`, JSON.stringify(project));
  const raw = await AsyncStorage.getItem(INDEX_KEY);
  const ids: string[] = raw ? JSON.parse(raw) : [];
  if (!ids.includes(project.id)) {
    await AsyncStorage.setItem(INDEX_KEY, JSON.stringify([...ids, project.id]));
  }
}

export async function saveProject(project: BuildProject): Promise<void> {
  const next = { ...project, updatedAt: Date.now() };
  await saveProjectLocal(next);
  pushCloudProject(next); // fire-and-forget — this device's save is never blocked by the network
}

export async function deleteProject(id: string): Promise<void> {
  await AsyncStorage.removeItem(`aun.build.project.${id}`);
  const raw = await AsyncStorage.getItem(INDEX_KEY);
  const ids: string[] = raw ? JSON.parse(raw) : [];
  await AsyncStorage.setItem(INDEX_KEY, JSON.stringify(ids.filter((existing) => existing !== id)));
  deleteCloudProject(id);
}

export async function createProject(name: string): Promise<BuildProject> {
  const project: BuildProject = {
    id: `bp_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
    name: name.trim() || "New project",
    files: [],
    messages: [],
    createdAt: Date.now(),
    updatedAt: Date.now(),
  };
  await saveProject(project);
  return project;
}

export function mergeFiles(existing: ProjectFile[], incoming: ProjectFile[]): ProjectFile[] {
  const map = new Map(existing.map((f) => [f.path, f] as const));
  for (const f of incoming) map.set(f.path, f);
  return Array.from(map.values());
}

/** Bundles HTML/CSS/JS project files into one self-contained HTML doc for the WebView preview. */
export function bundlePreviewHtml(files: ProjectFile[]): string {
  const html = files.find((f) => f.path === "index.html")?.content;
  if (!html) {
    return `<html><body style="background:#070B14;color:#8CA0BF;font-family:sans-serif;display:flex;align-items:center;justify-content:center;height:100vh;margin:0"><p>No index.html yet — ask the chat to build something.</p></body></html>`;
  }
  const css = files.filter((f) => f.path.endsWith(".css")).map((f) => f.content).join("\n");
  const js = files.filter((f) => f.path.endsWith(".js") && !f.path.endsWith(".config.js")).map((f) => f.content).join("\n");
  let out = html;
  if (css) out = out.includes("</head>") ? out.replace("</head>", `<style>${css}</style></head>`) : `<style>${css}</style>${out}`;
  if (js) out = out.includes("</body>") ? out.replace("</body>", `<script>${js}<\/script></body>`) : `${out}<script>${js}<\/script>`;
  return out;
}
