/**
 * Persistent build jobs (Phase 24).
 *
 * Every build gets a unique Job ID and continuously checkpoints its state
 * (step, provider, streamed output, logs, retries, file progress) so a page
 * refresh can RECONNECT to the job instead of restarting it:
 *  - completed file blocks inside the checkpointed stream are recovered and
 *    physically committed on resume — finished work is never thrown away
 *  - the resume request asks the AI for ONLY the remaining files
 *  - a job that is live in another tab is detected via its heartbeat and shown
 *    read-only (never restarted)
 *
 * Storage: localStorage always (memory fallback for tests/SSR); mirrored to
 * Supabase table `aun_jobs` (throttled, fire-and-forget) when Supabase is
 * connected in Settings, so job history survives the browser.
 *
 * HONEST LIMIT: the AI stream executes inside the browser tab. If every tab
 * closes, the stream dies — no browser-only app can keep executing. What this
 * module guarantees is that nothing already produced is lost and the job is
 * resumed from its checkpoint, not from zero.
 */

import { loadConnections } from "@/lib/connections";
import type { ProjectFile } from "@/lib/types";

export type JobStatus = "running" | "completed" | "failed" | "cancelled";

export interface BuildJob {
  /** Unique job id, e.g. job_m3kx9d2a_4821 */
  id: string;
  projectId: string;
  /** The original user prompt — resume never mutates it. */
  prompt: string;
  /** 0 = user build; >0 = automatic fix round (never offered for resume). */
  fixRound: number;
  status: JobStatus;
  /** Latest pipeline step, e.g. "provider: Groq llama-3.3-70b" */
  step: string;
  /** Last provider that produced output. */
  provider: string;
  /** Count of failed attempts (provider errors) so far. */
  retries: number;
  /** Checkpointed raw stream (capped — see STREAM_CAP). */
  streamText: string;
  /** Compact activity log lines (capped). */
  logs: string[];
  /** Complete file blocks seen in the stream so far. */
  fileCount: number;
  /** Files physically committed when the job finished. */
  committedFiles: number;
  startedAt: number;
  /** Heartbeat — every checkpoint bumps this; freshness = job alive in a tab. */
  updatedAt: number;
  /**
   * Set when the generation runs on the companion server as a background job
   * (Phase 25) — reopening the workspace reattaches to THAT job on the server
   * instead of offering a local checkpoint resume.
   */
  serverJobId?: string;
}

const JOBS_KEY = "aun.jobs.v1";
const STREAM_CAP = 300_000;
const LOG_CAP = 80;
/** A running job whose heartbeat is older than this is considered dead (tab closed). */
export const JOB_LIVE_MS = 10_000;
/** Jobs older than this are not offered for resume. */
export const JOB_RESUME_MAX_AGE_MS = 30 * 60_000;

/** localStorage with in-memory fallback (node tests / SSR). */
const memStore = new Map<string, string>();
function storeGet(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return memStore.get(key) ?? null;
  }
}
function storeSet(key: string, value: string): void {
  try {
    localStorage.setItem(key, value);
  } catch {
    memStore.set(key, value);
  }
}

type JobMap = Record<string, BuildJob>;

function loadAll(): JobMap {
  try {
    const raw = storeGet(JOBS_KEY);
    return raw ? (JSON.parse(raw) as JobMap) : {};
  } catch {
    return {};
  }
}

function saveAll(map: JobMap): void {
  try {
    storeSet(JOBS_KEY, JSON.stringify(map));
  } catch {
    // storage full — checkpointing degrades, never breaks the build
  }
}

/** Counts COMPLETE (closed) file blocks in a raw stream — an open fence is not a file. */
export function countCompleteFileBlocks(raw: string): number {
  return (raw.match(/```file:[^\n`]+\n[\s\S]*?```/g) ?? []).length;
}

export function createJob(projectId: string, prompt: string, fixRound: number): BuildJob {
  const job: BuildJob = {
    id: `job_${Date.now().toString(36)}_${Math.floor(Math.random() * 1e6).toString(36)}`,
    projectId,
    prompt,
    fixRound,
    status: "running",
    step: "created",
    provider: "",
    retries: 0,
    streamText: "",
    logs: [],
    fileCount: 0,
    committedFiles: 0,
    startedAt: Date.now(),
    updatedAt: Date.now(),
  };
  const map = loadAll();
  map[projectId] = job;
  saveAll(map);
  void mirrorJob(job);
  return job;
}

/** Per-project throttle timestamps: stream checkpoints (local) and Supabase mirrors. */
const lastStreamWrite = new Map<string, number>();
const lastMirror = new Map<string, number>();
const STREAM_THROTTLE_MS = 1_500;
const MIRROR_THROTTLE_MS = 5_000;

export interface JobPatch {
  step?: string;
  provider?: string;
  retries?: number;
  streamText?: string;
  logs?: string[];
  fileCount?: number;
  serverJobId?: string;
}

/**
 * Checkpoints the running job. Stream-only patches are throttled to one write
 * per 1.5s; step/provider/log patches write immediately. Every write bumps the
 * heartbeat (updatedAt).
 */
export function checkpointJob(projectId: string, patch: JobPatch): void {
  const streamOnly = patch.streamText !== undefined && patch.step === undefined && patch.logs === undefined;
  if (streamOnly) {
    const last = lastStreamWrite.get(projectId) ?? 0;
    if (Date.now() - last < STREAM_THROTTLE_MS) return;
    lastStreamWrite.set(projectId, Date.now());
  }
  const map = loadAll();
  const job = map[projectId];
  if (!job || job.status !== "running") return;
  if (patch.step !== undefined) job.step = patch.step.slice(0, 200);
  if (patch.provider !== undefined && patch.provider) job.provider = patch.provider.slice(0, 100);
  if (patch.retries !== undefined) job.retries = patch.retries;
  if (patch.streamText !== undefined) {
    job.streamText = patch.streamText.slice(0, STREAM_CAP);
    job.fileCount = countCompleteFileBlocks(job.streamText);
  }
  if (patch.fileCount !== undefined) job.fileCount = patch.fileCount;
  if (patch.logs !== undefined) job.logs = patch.logs.slice(-LOG_CAP);
  if (patch.serverJobId !== undefined) job.serverJobId = patch.serverJobId;
  job.updatedAt = Date.now();
  saveAll(map);
  const lastM = lastMirror.get(projectId) ?? 0;
  if (Date.now() - lastM >= MIRROR_THROTTLE_MS) {
    lastMirror.set(projectId, Date.now());
    void mirrorJob(job);
  }
}

/** Marks the job finished. Idempotent — a job already closed keeps its verdict. */
export function finishJob(projectId: string, status: Exclude<JobStatus, "running">, extra?: { committedFiles?: number; step?: string }): void {
  const map = loadAll();
  const job = map[projectId];
  if (!job || job.status !== "running") return;
  job.status = status;
  if (extra?.committedFiles !== undefined) job.committedFiles = extra.committedFiles;
  if (extra?.step) job.step = extra.step.slice(0, 200);
  job.updatedAt = Date.now();
  // The heavy stream is no longer needed once the job is closed.
  job.streamText = "";
  saveAll(map);
  void mirrorJob(job);
}

export function clearJob(projectId: string): void {
  const map = loadAll();
  if (map[projectId]) {
    delete map[projectId];
    saveAll(map);
  }
}

/**
 * Returns the RUNNING job for a project (the one a refresh interrupted or that
 * is live in another tab). Closed or too-old jobs are not returned.
 */
export function loadActiveJob(projectId: string, maxAgeMs: number = JOB_RESUME_MAX_AGE_MS): BuildJob | null {
  const job = loadAll()[projectId];
  if (!job || job.status !== "running") return null;
  if (Date.now() - job.updatedAt > maxAgeMs) return null;
  return job;
}

/** True when the job's heartbeat is fresh — it is executing in some open tab RIGHT NOW. */
export function isJobLive(job: BuildJob, now: number = Date.now()): boolean {
  return now - job.updatedAt < JOB_LIVE_MS;
}

/**
 * Recovers the COMPLETE file blocks from a checkpointed stream using the
 * injected parser (parseBuildOutput). Unclosed fences are never recovered.
 */
export function recoverCompletedFiles(
  job: BuildJob,
  parse: (raw: string) => { files: ProjectFile[] | null; commentary: string },
): ProjectFile[] {
  if (!job.streamText) return [];
  return parse(job.streamText).files ?? [];
}

/**
 * Builds the resume request. NEVER equal to a plain restart when work was
 * recovered: already-completed files are declared as saved and the AI is asked
 * for ONLY the remaining ones.
 */
export function buildResumePrompt(job: BuildJob, recoveredPaths: string[]): string {
  if (recoveredPaths.length === 0) return job.prompt;
  return [
    `RESUME OF AN INTERRUPTED BUILD (job ${job.id}). The original request was:`,
    `"${job.prompt}"`,
    ``,
    // NOTE: deliberately "DONE" not "COMPLETED" — the word "complete" is a
    // big-build signal for computeAllowance(); using it here would silently
    // inflate the effort/debug-round budget on every resume vs. what the
    // original request actually got, breaking budget continuity across resume.
    `These files were ALREADY DONE before the interruption and are saved in the project: ${recoveredPaths.join(", ")}.`,
    `Do NOT regenerate them unless one of them must change for consistency.`,
    `Continue the build and output ONLY the remaining files needed to finish the original request.`,
  ].join("\n");
}

/** Row shape for the Supabase `aun_jobs` mirror (snake_case, no heavy stream). */
export function supabaseJobPayload(job: BuildJob): Record<string, unknown> {
  return {
    id: job.id,
    project_id: job.projectId,
    status: job.status,
    step: job.step,
    provider: job.provider,
    prompt: job.prompt.slice(0, 2000),
    fix_round: job.fixRound,
    retries: job.retries,
    stream_chars: job.streamText.length,
    file_count: job.fileCount,
    committed_files: job.committedFiles,
    logs: job.logs.slice(-30),
    started_at: new Date(job.startedAt).toISOString(),
    updated_at: new Date(job.updatedAt).toISOString(),
  };
}

let mirrorWarned = false;

/**
 * Fire-and-forget upsert of the job row to Supabase (`aun_jobs`). Silent no-op
 * when Supabase is not connected; a missing table warns once in the console
 * (with the CREATE TABLE statement) and never affects the build.
 */
export async function mirrorJob(job: BuildJob): Promise<boolean> {
  const conns = loadConnections();
  if (!conns.supabaseUrl || !conns.supabaseAnonKey) return false;
  try {
    const res = await fetch(`${conns.supabaseUrl.replace(/\/+$/, "")}/rest/v1/aun_jobs?on_conflict=id`, {
      method: "POST",
      headers: {
        apikey: conns.supabaseAnonKey,
        Authorization: `Bearer ${conns.supabaseAnonKey}`,
        "Content-Type": "application/json",
        Prefer: "resolution=merge-duplicates",
      },
      body: JSON.stringify([supabaseJobPayload(job)]),
    });
    if (!res.ok && !mirrorWarned) {
      mirrorWarned = true;
      console.warn(
        `[jobs] Supabase mirror failed (${res.status}). Create the table once in the Supabase SQL editor:\n` +
          `create table if not exists aun_jobs (id text primary key, project_id text not null, status text not null, step text, provider text, prompt text, fix_round int default 0, retries int default 0, stream_chars int default 0, file_count int default 0, committed_files int default 0, logs jsonb, started_at timestamptz, updated_at timestamptz);\n` +
          `alter table aun_jobs enable row level security;\n` +
          `create policy "aun_jobs_anon" on aun_jobs for all using (true) with check (true);`,
      );
    }
    return res.ok;
  } catch {
    return false;
  }
}
