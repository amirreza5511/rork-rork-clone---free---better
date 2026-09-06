/**
 * Real cross-device project sync (fix for "projects differ between phone and PC").
 *
 * Same contract/shared backend as web/src/lib/cloudSync.ts — every project
 * pushed here the moment it changes, pulled/merged on load, keyed by this
 * project's team id (no login screen exists yet, so this is the only stable
 * identity every device running this app shares) — automatic, no manual
 * setup. If accounts are added later, swap the key for the signed-in user id.
 */
import type { BuildProject, ChatMessage, ProjectFile } from "@/lib/buildProjects";

const FUNCTIONS_URL = process.env.EXPO_PUBLIC_RORK_FUNCTIONS_URL ?? "";
const TEAM_ID = process.env.EXPO_PUBLIC_TEAM_ID ?? "shared";

export function cloudSyncAvailable(): boolean {
  return Boolean(FUNCTIONS_URL);
}

function headers(): Record<string, string> {
  return { "Content-Type": "application/json", "X-Sync-Key": TEAM_ID };
}

export interface CloudProject {
  id: string;
  name: string;
  files: ProjectFile[];
  messages: ChatMessage[];
  createdAt: number;
  updatedAt: number;
  meta?: Record<string, unknown>;
  deleted?: boolean;
}

export function toCloudProject(p: BuildProject): CloudProject {
  return { id: p.id, name: p.name, files: p.files, messages: p.messages, createdAt: p.createdAt, updatedAt: p.updatedAt };
}

export function fromCloudProject(c: CloudProject): BuildProject {
  return { id: c.id, name: c.name, files: c.files, messages: c.messages, createdAt: c.createdAt, updatedAt: c.updatedAt };
}

/** Fetches every project in the shared store. Never throws — [] on any failure. */
export async function pullCloudProjects(): Promise<CloudProject[]> {
  if (!cloudSyncAvailable()) return [];
  try {
    const res = await fetch(`${FUNCTIONS_URL}/projects`, { headers: headers() });
    if (!res.ok) throw new Error(`sync pull failed (${res.status})`);
    const data = (await res.json()) as { ok?: boolean; projects?: CloudProject[] };
    return data.projects ?? [];
  } catch (err) {
    console.log("[cloudSync] pull failed — staying on local data", err);
    return [];
  }
}

const pushQueue = new Map<string, ReturnType<typeof setTimeout>>();
const PUSH_DEBOUNCE_MS = 1_200;

/** Pushes one project, debounced per-id. Fire-and-forget — never blocks the caller. */
export function pushCloudProject(project: BuildProject): void {
  if (!cloudSyncAvailable()) return;
  const existing = pushQueue.get(project.id);
  if (existing) clearTimeout(existing);
  pushQueue.set(
    project.id,
    setTimeout(() => {
      pushQueue.delete(project.id);
      const body = JSON.stringify(toCloudProject(project));
      fetch(`${FUNCTIONS_URL}/projects/${encodeURIComponent(project.id)}`, { method: "PUT", headers: headers(), body }).catch((err) =>
        console.log("[cloudSync] push failed — will retry on next change", err),
      );
    }, PUSH_DEBOUNCE_MS),
  );
}

export function deleteCloudProject(id: string): void {
  if (!cloudSyncAvailable()) return;
  fetch(`${FUNCTIONS_URL}/projects/${encodeURIComponent(id)}`, { method: "DELETE", headers: headers() }).catch((err) =>
    console.log("[cloudSync] delete failed", err),
  );
}
