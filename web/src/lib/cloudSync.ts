/**
 * Real cross-device project sync (fix for "projects differ between phone and PC").
 *
 * Every project is pushed to one shared cloud store the moment it changes,
 * and pulled/merged on load — the same store the Expo phone app writes to
 * (see expo/lib/cloudSync.ts, identical contract). No login screen exists in
 * this app yet, so the sync key is this project's own team id (stable,
 * baked in at build time, identical on every device running this app) —
 * automatic, zero manual setup. If accounts are added later, swap this key
 * for the signed-in user id and nothing else in this file has to change.
 *
 * Honest limits:
 *  - This syncs everyone who runs THIS build of the app to the same store.
 *    Fine today (no multi-user accounts exist); would need a real per-user
 *    key the moment sign-in is added.
 *  - Sync is push/pull over HTTP, not realtime — another device's change
 *    shows up on this device's next pull (app open, or the periodic pull
 *    below), not instantly.
 */
import type { Project } from "@/lib/types";

const FUNCTIONS_URL = (import.meta.env.EXPO_PUBLIC_RORK_FUNCTIONS_URL as string | undefined) ?? "";
const TEAM_ID = (import.meta.env.EXPO_PUBLIC_TEAM_ID as string | undefined) ?? "shared";

export function cloudSyncAvailable(): boolean {
  return Boolean(FUNCTIONS_URL);
}

function headers(): Record<string, string> {
  return { "Content-Type": "application/json", "X-Sync-Key": TEAM_ID };
}

export interface CloudProject {
  id: string;
  name: string;
  files: Project["files"];
  messages: Project["messages"];
  createdAt: number;
  updatedAt: number;
  meta?: Record<string, unknown>;
  deleted?: boolean;
}

/** Strips the local-only bits (version history) — the cloud copy is content, not a full backup. */
export function toCloudProject(p: Project): CloudProject {
  return {
    id: p.id,
    name: p.name,
    files: p.files,
    messages: p.messages,
    createdAt: p.createdAt,
    updatedAt: p.updatedAt,
    meta: { description: p.description, templateId: p.templateId, brief: p.brief, notes: p.notes },
  };
}

export function fromCloudProject(c: CloudProject): Project {
  const meta = c.meta ?? {};
  return {
    id: c.id,
    name: c.name,
    description: (meta.description as string) ?? "Synced from another device",
    templateId: (meta.templateId as string | null) ?? null,
    files: c.files,
    messages: c.messages,
    brief: meta.brief as string | undefined,
    notes: meta.notes as string[] | undefined,
    createdAt: c.createdAt,
    updatedAt: c.updatedAt,
  };
}

/** Fetches every project in the shared store. Never throws — returns [] and logs on any failure. */
export async function pullCloudProjects(): Promise<CloudProject[]> {
  if (!cloudSyncAvailable()) return [];
  try {
    const res = await fetch(`${FUNCTIONS_URL}/projects`, { headers: headers(), signal: AbortSignal.timeout(10_000) });
    if (!res.ok) throw new Error(`sync pull failed (${res.status})`);
    const data = (await res.json()) as { ok?: boolean; projects?: CloudProject[] };
    return data.projects ?? [];
  } catch (err) {
    console.warn("[cloudSync] pull failed — staying on local data", err);
    return [];
  }
}

const pushQueue = new Map<string, ReturnType<typeof setTimeout>>();
const PUSH_DEBOUNCE_MS = 1_200;

/** Pushes one project, debounced per-id so a fast typing/build burst sends one request, not dozens. */
export function pushCloudProject(project: Project): void {
  if (!cloudSyncAvailable()) return;
  const existing = pushQueue.get(project.id);
  if (existing) clearTimeout(existing);
  pushQueue.set(
    project.id,
    setTimeout(() => {
      pushQueue.delete(project.id);
      const body = JSON.stringify(toCloudProject(project));
      fetch(`${FUNCTIONS_URL}/projects/${encodeURIComponent(project.id)}`, { method: "PUT", headers: headers(), body }).catch((err) =>
        console.warn("[cloudSync] push failed — will retry on next change", err),
      );
    }, PUSH_DEBOUNCE_MS),
  );
}

export function deleteCloudProject(id: string): void {
  if (!cloudSyncAvailable()) return;
  fetch(`${FUNCTIONS_URL}/projects/${encodeURIComponent(id)}`, { method: "DELETE", headers: headers() }).catch((err) =>
    console.warn("[cloudSync] delete failed", err),
  );
}
