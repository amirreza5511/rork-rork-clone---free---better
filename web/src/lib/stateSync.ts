/**
 * Companion v3 state sync (Phase 3).
 *
 * Mirrors the per-project browser stores — prompt queue, project memory,
 * checkpoints, agent tasks and (companion v4) self-improvement state — to the
 * companion server's disk (`/state/:projectId/:kind`), so
 * they survive browser close AND server restart. Browser storage remains the
 * always-working offline layer; the server copy is adopted only when NEWER
 * (per the pinned `syncDecision` rule). Requires Companion v3; against v2 the
 * endpoints 404 and everything silently stays browser-only.
 *
 * Auth: the same `Authorization: Bearer <AUN_TOKEN>` as every companion call.
 */

import { loadServer, serverConfigured } from "@/lib/server";

export type SyncKind = "queue" | "memory" | "checkpoints" | "tasks" | "evolution" | "project" | "source";

/**
 * Project snapshot pushed to the companion server (v5 "project" kind) so the
 * MOBILE companion can see the app built on the PC: name, file list, and the
 * pre-bundled HTML the phone renders directly in a WebView.
 */
export interface ProjectSnapshot {
  name: string;
  updatedAt: number;
  fileCount: number;
  filePaths: string[];
  /** Single-document bundle of the app (same bundler as the studio preview). */
  html: string;
}

/** Snapshot size guard — the companion server rejects bodies over ~20 MB. */
export const PROJECT_SNAPSHOT_MAX_HTML_CHARS = 4_000_000;

/**
 * Companion v5 "source" kind — the REAL project (not just a view snapshot):
 * files + chat + name, so a project created on one device exists as a full,
 * editable project on every other device. Version history stays per-device
 * (it is huge and derivable); that is stated honestly in the UI.
 */
export interface ProjectSource {
  id: string;
  name: string;
  description: string;
  files: { path: string; content: string }[];
  messages: unknown[];
  brief?: string;
  notes?: string[];
  createdAt: number;
  updatedAt: number;
}

/** Cap chat history in the synced source — newest messages win. */
export const PROJECT_SOURCE_MAX_MESSAGES = 300;

/** Builds the cross-device project source payload (pinned by tests). */
export function buildProjectSource(project: {
  id: string;
  name: string;
  description: string;
  files: { path: string; content: string }[];
  messages: unknown[];
  brief?: string;
  notes?: string[];
  createdAt: number;
  updatedAt: number;
}): ProjectSource {
  return {
    id: project.id,
    name: project.name,
    description: project.description,
    files: project.files,
    messages: project.messages.slice(-PROJECT_SOURCE_MAX_MESSAGES),
    brief: project.brief,
    notes: project.notes,
    createdAt: project.createdAt,
    updatedAt: project.updatedAt,
  };
}

/**
 * Per-project cross-device decision (pinned by tests) — direct newer-wins on
 * the project's own updatedAt:
 *  - server has it, local doesn't → adopt
 *  - local has it, server doesn't → push
 *  - server strictly newer → adopt; local strictly newer → push; equal → none
 */
export function projectSyncAction(localUpdatedAt: number | null, serverUpdatedAt: number | null): "adopt" | "push" | "none" {
  if (serverUpdatedAt === null && localUpdatedAt === null) return "none";
  if (serverUpdatedAt === null) return "push";
  if (localUpdatedAt === null) return "adopt";
  if (serverUpdatedAt > localUpdatedAt) return "adopt";
  if (localUpdatedAt > serverUpdatedAt) return "push";
  return "none";
}

/**
 * Pure builder for the phone-facing project snapshot (pinned by tests).
 * Oversized bundles are replaced by an honest "too large" page rather than
 * silently truncated HTML that would render broken.
 */
export function buildProjectSnapshot(name: string, filePaths: string[], html: string): ProjectSnapshot {
  const safeHtml =
    html.length > PROJECT_SNAPSHOT_MAX_HTML_CHARS
      ? `<!doctype html><html><body style="font-family:system-ui;background:#0a0b14;color:#e6e8f0;display:grid;place-items:center;height:100vh;margin:0"><div style="text-align:center;padding:24px"><h2>App too large for phone preview</h2><p>This app bundles to ${(html.length / 1_000_000).toFixed(1)} MB — above the ${(PROJECT_SNAPSHOT_MAX_HTML_CHARS / 1_000_000).toFixed(0)} MB sync limit. Open it in the studio on your PC.</p></div></body></html>`
      : html;
  return {
    name: name.trim() || "Untitled project",
    updatedAt: Date.now(),
    fileCount: filePaths.length,
    filePaths: filePaths.slice(0, 200),
    html: safeHtml,
  };
}

export interface StateEnvelope<T> {
  data: T;
  updatedAt: number;
}

/**
 * Newer-wins adoption rule (pinned by stateSync.test.ts):
 *  - no server copy → keep local (and push it)
 *  - no local stamp but a server copy exists → adopt the server copy
 *  - server strictly newer than the last synced local stamp → adopt server
 *  - otherwise → keep local
 */
export function syncDecision(localStamp: number | null, serverUpdatedAt: number | null): "use-server" | "use-local" {
  if (serverUpdatedAt === null) return "use-local";
  if (localStamp === null) return "use-server";
  return serverUpdatedAt > localStamp ? "use-server" : "use-local";
}

/** True when state sync can run at all (companion configured). */
export function stateSyncAvailable(): boolean {
  return serverConfigured();
}

/** Gentle periodic re-pull cadence for phone-decidable stores (tasks + evolution). */
export const REPULL_INTERVAL_MS = 20_000;

/**
 * Pure gate for the mid-session re-pull (pinned by tests): runs only when
 * sync is available, the initial per-open pull already finished (so newer
 * local work was pushed first), and the workspace is IDLE — never during a
 * build, chat reply, or task run (adoption mid-merge could clobber work).
 */
export function shouldRepull(opts: { available: boolean; initialPullDone: boolean; busy: boolean }): boolean {
  return opts.available && opts.initialPullDone && !opts.busy;
}

function base(): string {
  return loadServer().url.replace(/\/+$/, "");
}

function authHeaders(): Record<string, string> {
  return { Authorization: `Bearer ${loadServer().token}`, "Content-Type": "application/json" };
}

/* Local stamps: the updatedAt of the last successfully synced copy per key. */

const STAMP_PREFIX = "aun.sync.v1.";
const stampFallback = new Map<string, number>();

export function getLocalStamp(projectId: string, kind: SyncKind): number | null {
  const key = `${STAMP_PREFIX}${projectId}.${kind}`;
  try {
    const raw = localStorage.getItem(key);
    return raw ? Number(raw) : null;
  } catch {
    return stampFallback.get(key) ?? null;
  }
}

export function setLocalStamp(projectId: string, kind: SyncKind, updatedAt: number): void {
  const key = `${STAMP_PREFIX}${projectId}.${kind}`;
  stampFallback.set(key, updatedAt);
  try {
    localStorage.setItem(key, String(updatedAt));
  } catch {
    // fallback stamp kept
  }
}

/** One entry in the server's project-state index (GET /state, companion v4+). */
export interface SyncIndexEntry {
  id: string;
  kinds: string[];
  updatedAt: number;
}

/** Lists all projects the server has state for. Empty array on v3 (no /state index). */
export async function fetchSyncIndex(): Promise<SyncIndexEntry[]> {
  const res = await fetch(`${base()}/state`, { headers: authHeaders(), signal: AbortSignal.timeout(8000) });
  if (res.status === 404) return [];
  if (!res.ok) throw new Error(`state index failed (${res.status})`);
  const data = (await res.json()) as { ok?: boolean; projects?: SyncIndexEntry[] };
  return Array.isArray(data.projects) ? data.projects : [];
}

/** Pulls the server copy of one store. null = server has none (or v2 without /state). */
export async function pullState<T>(projectId: string, kind: SyncKind): Promise<StateEnvelope<T> | null> {
  const res = await fetch(`${base()}/state/${encodeURIComponent(projectId)}/${kind}`, {
    headers: authHeaders(),
    signal: AbortSignal.timeout(8000),
  });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`state pull failed (${res.status})`);
  const data = (await res.json()) as { ok?: boolean; data?: T; updatedAt?: number };
  if (!data.ok || data.data === undefined) return null;
  return { data: data.data, updatedAt: Number(data.updatedAt ?? 0) };
}

/**
 * Pushes one store to the server (fire-and-forget from call sites). The server
 * rejects with 409 when its copy is NEWER — we then leave local untouched and
 * let the next pull adopt it. Returns true when the server accepted.
 */
export async function pushState<T>(projectId: string, kind: SyncKind, data: T): Promise<boolean> {
  const updatedAt = Date.now();
  const res = await fetch(`${base()}/state/${encodeURIComponent(projectId)}/${kind}`, {
    method: "POST",
    headers: authHeaders(),
    signal: AbortSignal.timeout(8000),
    body: JSON.stringify({ data, updatedAt }),
  });
  if (res.status === 409) return false; // server copy newer — never clobber
  if (!res.ok) throw new Error(`state push failed (${res.status})`);
  setLocalStamp(projectId, kind, updatedAt);
  return true;
}
