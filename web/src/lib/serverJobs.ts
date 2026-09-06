/**
 * Companion-server build jobs (Phase 25).
 *
 * When the user's companion server (Settings → My Server) is connected, the AI
 * generation for a build runs ON THE SERVER as a persistent background job:
 *  - the job id is returned immediately; generation + file-block parsing
 *    continue server-side
 *  - closing or refreshing the browser does NOT stop the build
 *  - reopening the workspace reattaches to the active job (never restarts it)
 *  - the same job id is deduplicated server-side — a duplicate create request
 *    reattaches instead of restarting
 *  - jobs survive companion restarts (resumed from disk on boot)
 *  - job state mirrors to the Supabase `aun_jobs` table when connected
 *
 * Auth: every request carries the existing companion token
 * (Authorization: Bearer <AUN_TOKEN>) — the same auth as /relay and /publish.
 *
 * The in-browser build path stays fully intact as the fallback whenever the
 * companion is unreachable or refuses the job.
 */

import { fallbackChain } from "@/lib/providers";
import { loadServer, serverConfigured } from "@/lib/server";
import type { ProjectFile } from "@/lib/types";

export type ServerJobStatus = "queued" | "running" | "completed" | "failed" | "cancelled";

export interface ServerJob {
  id: string;
  projectId: string;
  status: ServerJobStatus;
  step: string;
  provider: string;
  retries: number;
  logs: string[];
  outputChars: number;
  /** Rolling tail of the streamed output (progress display only). */
  outputTail: string;
  /** Full output — present only on a ?full=1 fetch of a completed job. */
  output?: string;
  /** Server-parsed complete file blocks — present only on a full fetch of a completed job. */
  files?: ProjectFile[];
  fileCount: number;
  error: string;
  createdAt: number;
  updatedAt: number;
}

/** True when a companion server is configured — the server build path may be tried. */
export function serverBuildAvailable(): boolean {
  return serverConfigured();
}

function base(): string {
  return loadServer().url.replace(/\/+$/, "");
}

function authHeaders(): Record<string, string> {
  return { Authorization: `Bearer ${loadServer().token}`, "Content-Type": "application/json" };
}

/**
 * Provider endpoints the companion may call, in the exact same failover order
 * as in-browser builds. Local AI is excluded — the user's localhost is
 * unreachable from the server.
 */
export function jobEndpointsPayload(requestChars?: number): { url: string; headers: Record<string, string>; model: string; label: string }[] {
  return fallbackChain({ requestChars })
    .filter((ep) => ep.provider !== "local")
    .map((ep) => ({ url: ep.url, headers: ep.headers, model: ep.model, label: ep.label }));
}

/* ------------------------------------------------------------------ */
/* Pure decision rules — mirrored in companion/aun-companion.mjs.      */
/* Regression-tested; keep both sides in sync.                         */
/* ------------------------------------------------------------------ */

/**
 * DUPLICATE PREVENTION rule (mirror of the companion's POST /jobs handler):
 * a job id that already exists on the server is NEVER restarted — the create
 * request reattaches to the existing job regardless of its status. Retrying a
 * failed job goes through the explicit /retry endpoint only.
 */
export function duplicateDecision(existingStatus: ServerJobStatus | undefined): "create" | "reuse" {
  return existingStatus === undefined ? "create" : "reuse";
}

/**
 * SERVER RESTART RECOVERY rule (mirror of the companion's boot loop): jobs
 * that were queued/running when the process died are resumed automatically;
 * closed jobs keep their verdict forever.
 */
export function bootRecoveryAction(status: ServerJobStatus): "resume" | "keep" {
  return status === "running" || status === "queued" ? "resume" : "keep";
}

/**
 * What the workspace must do when it reopens and finds a checkpoint pointing
 * at a server job:
 *  - "fallback-local": job unknown on the server → the local checkpoint
 *    banner (browser flow) remains the fallback
 *  - "attach": job still executing server-side → attach read-only, NEVER restart
 *  - "commit": job finished while the browser was closed → collect + commit once
 *  - "failed" / "cancelled": report honestly, offer retry
 */
export function reattachAction(job: ServerJob | null): "fallback-local" | "attach" | "commit" | "failed" | "cancelled" {
  if (!job) return "fallback-local";
  if (job.status === "queued" || job.status === "running") return "attach";
  if (job.status === "completed") return "commit";
  if (job.status === "failed") return "failed";
  return "cancelled";
}

/* ------------------------------------------------------------------ */
/* HTTP client                                                         */
/* ------------------------------------------------------------------ */

export interface CreateServerJobRequest {
  /** Client-chosen id — the server dedupes on it (refresh-safe idempotency key). */
  id: string;
  projectId: string;
  prompt: string;
  messages: { role: string; content: string }[];
  supabase?: { url: string; anonKey: string };
  /** Same field as jobs.ts's BuildJob.fixRound — kept in sync so the companion's
   *  Supabase mirror never drifts from the browser job for the same build. */
  fixRound?: number;
}

/** Creates (or reattaches to) a job. Returns immediately — generation continues server-side. */
export async function createServerJob(req: CreateServerJobRequest): Promise<{ job: ServerJob; duplicate: boolean }> {
  const res = await fetch(`${base()}/jobs`, {
    method: "POST",
    headers: authHeaders(),
    signal: AbortSignal.timeout(12000),
    // Size-aware endpoint order: the server tries Mistral first for large
    // requests and skips Groq/disabled/cooling providers — same rules as
    // in-browser builds.
    body: JSON.stringify({ ...req, endpoints: jobEndpointsPayload(JSON.stringify(req.messages).length) }),
  });
  if (!res.ok) throw new Error(`companion /jobs answered ${res.status}`);
  const data = (await res.json()) as { ok?: boolean; duplicate?: boolean; job?: ServerJob };
  if (!data.ok || !data.job) throw new Error("companion refused the job");
  return { job: data.job, duplicate: Boolean(data.duplicate) };
}

export async function fetchServerJob(id: string, full = false): Promise<ServerJob | null> {
  const res = await fetch(`${base()}/jobs/${encodeURIComponent(id)}${full ? "?full=1" : ""}`, {
    headers: authHeaders(),
    signal: AbortSignal.timeout(10000),
  });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`companion job fetch failed (${res.status})`);
  const data = (await res.json()) as { job?: ServerJob };
  return data.job ?? null;
}

export async function cancelServerJob(id: string): Promise<void> {
  await fetch(`${base()}/jobs/${encodeURIComponent(id)}/cancel`, {
    method: "POST",
    headers: authHeaders(),
    signal: AbortSignal.timeout(8000),
  }).catch(() => undefined);
}

export async function retryServerJob(id: string): Promise<ServerJob | null> {
  const res = await fetch(`${base()}/jobs/${encodeURIComponent(id)}/retry`, {
    method: "POST",
    headers: authHeaders(),
    signal: AbortSignal.timeout(8000),
  });
  if (!res.ok) throw new Error(`companion retry failed (${res.status})`);
  const data = (await res.json()) as { job?: ServerJob };
  return data.job ?? null;
}

/**
 * Attaches to a job and polls until it reaches a terminal state. The job runs
 * entirely server-side — transient network drops here do NOT affect it; polling
 * simply continues. Aborting the signal cancels the SERVER job too (user Stop).
 * Resolves with the full completed job (output + files).
 */
export async function attachServerJob(
  id: string,
  callbacks: { onProgress?: (job: ServerJob) => void },
  signal?: AbortSignal,
  pollMs = 2500,
): Promise<ServerJob> {
  for (;;) {
    if (signal?.aborted) {
      await cancelServerJob(id);
      const err = new Error("aborted");
      err.name = "AbortError";
      throw err;
    }
    let job: ServerJob | null = null;
    try {
      job = await fetchServerJob(id);
    } catch {
      // Transient network/disconnect — the job keeps running server-side; keep polling.
    }
    if (job) {
      callbacks.onProgress?.(job);
      if (job.status === "completed") return (await fetchServerJob(id, true)) ?? job;
      if (job.status === "failed") {
        throw new Error(
          `Server job ${id} failed: ${job.error || "every provider failed"}\nServer log tail:\n${job.logs.slice(-6).join("\n")}`,
        );
      }
      if (job.status === "cancelled") {
        const err = new Error("cancelled on server");
        err.name = "AbortError";
        throw err;
      }
    }
    await new Promise((r) => setTimeout(r, pollMs));
  }
}
