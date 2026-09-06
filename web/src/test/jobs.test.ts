/**
 * Regression tests for REFRESH DURING BUILD (persistent jobs, Phase 24).
 *
 * The bug class: builds were browser-session state — a refresh lost everything
 * and the old flow restarted the prompt from zero. These tests pin the new
 * contract: every build has a Job ID, checkpoints persist step/provider/
 * stream/logs/retries, a "reload" reconnects to the same job with its
 * progress, completed files are recovered, and resume NEVER restarts work
 * that already finished.
 *
 * (In the node test environment localStorage is absent, so the store's
 * memory fallback is exercised — the exact same code path.)
 */
import { describe, expect, it } from "vitest";

import {
  JOB_LIVE_MS,
  buildResumePrompt,
  checkpointJob,
  clearJob,
  countCompleteFileBlocks,
  createJob,
  finishJob,
  isJobLive,
  loadActiveJob,
  recoverCompletedFiles,
  supabaseJobPayload,
} from "@/lib/jobs";
import { parseBuildOutput } from "@/services/aiEngine";

/** A stream cut mid-file: index.html and styles.css finished, app.js truncated. */
const INTERRUPTED_STREAM = [
  "Building your dashboard.",
  "```file:index.html\n<html><body>ok</body></html>\n```",
  "```file:styles.css\nbody{margin:0}\n```",
  "```file:app.js\nconsole.log('cut mid-str",
].join("\n");

describe("job identity & lifecycle", () => {
  it("every build gets a unique Job ID and starts running", () => {
    const a = createJob("p1", "build a todo app", 0);
    const b = createJob("p2", "build a shop", 0);
    expect(a.id).not.toBe(b.id);
    expect(a.id).toMatch(/^job_/);
    expect(a.status).toBe("running");
    clearJob("p1");
    clearJob("p2");
  });

  it("a finished job is never offered for reconnect", () => {
    createJob("p3", "x", 0);
    finishJob("p3", "completed", { committedFiles: 4 });
    expect(loadActiveJob("p3")).toBeNull();
    clearJob("p3");
  });

  it("finishJob is idempotent — a closed verdict is never overwritten", () => {
    createJob("p4", "x", 0);
    finishJob("p4", "completed");
    finishJob("p4", "failed"); // the finally-block safety net must not flip it
    expect(loadActiveJob("p4")).toBeNull();
    clearJob("p4");
  });

  it("jobs older than the max age are not offered for resume", async () => {
    createJob("p5", "x", 0);
    await new Promise((r) => setTimeout(r, 5));
    expect(loadActiveJob("p5", 1)).toBeNull();
    expect(loadActiveJob("p5")).not.toBeNull();
    clearJob("p5");
  });
});

describe("REFRESH DURING BUILD: reconnect with full progress", () => {
  it("checkpointed step/provider/retries/logs/stream survive a 'reload'", () => {
    createJob("p6", "build a crypto dashboard", 0);
    checkpointJob("p6", {
      step: "provider: Groq llama-3.3-70b — streaming",
      provider: "Groq llama-3.3-70b",
      retries: 1,
      logs: ["→ engine: Understanding request…", "✗ provider: Cerebras failed: 429", "→ provider: Groq llama-3.3-70b"],
      streamText: INTERRUPTED_STREAM,
    });
    // "reload": nothing in memory except the persisted store
    const job = loadActiveJob("p6");
    expect(job).not.toBeNull();
    expect(job?.step).toContain("Groq");
    expect(job?.provider).toBe("Groq llama-3.3-70b");
    expect(job?.retries).toBe(1);
    expect(job?.logs).toHaveLength(3);
    expect(job?.fileCount).toBe(2); // only CLOSED file blocks count
    clearJob("p6");
  });

  it("recovers ONLY the complete files — the truncated one is never recovered", () => {
    const job = createJob("p7", "build a crypto dashboard", 0);
    checkpointJob("p7", { step: "streaming", streamText: INTERRUPTED_STREAM });
    const recovered = recoverCompletedFiles(loadActiveJob("p7") ?? job, parseBuildOutput);
    expect(recovered.map((f) => f.path)).toEqual(["index.html", "styles.css"]);
    clearJob("p7");
  });

  it("NEVER restarts: resume prompt keeps recovered work and asks only for the rest", () => {
    const job = createJob("p8", "build a crypto dashboard", 0);
    const prompt = buildResumePrompt(job, ["index.html", "styles.css"]);
    expect(prompt).not.toBe(job.prompt); // not a plain restart
    expect(prompt).toContain("index.html, styles.css");
    expect(prompt).toContain("ONLY the remaining files");
    expect(prompt).toContain(job.prompt); // original request preserved verbatim
    clearJob("p8");
  });

  it("nothing completed before the cut → honest resume is the original prompt", () => {
    const job = createJob("p9", "build a game", 0);
    expect(buildResumePrompt(job, [])).toBe(job.prompt);
    clearJob("p9");
  });

  it("live-in-another-tab detection: fresh heartbeat = live, stale = interrupted", () => {
    const job = createJob("p10", "x", 0);
    expect(isJobLive(job)).toBe(true); // heartbeat just written
    expect(isJobLive(job, Date.now() + JOB_LIVE_MS + 1)).toBe(false);
    clearJob("p10");
  });

  it("checkpoints are ignored after the job is closed (no zombie writes)", () => {
    createJob("p11", "x", 0);
    finishJob("p11", "cancelled");
    checkpointJob("p11", { step: "late event after abort" });
    expect(loadActiveJob("p11")).toBeNull();
    clearJob("p11");
  });
});

describe("stream accounting & Supabase mirror payload", () => {
  it("countCompleteFileBlocks: open fences are not files", () => {
    expect(countCompleteFileBlocks(INTERRUPTED_STREAM)).toBe(2);
    expect(countCompleteFileBlocks("```file:a.js\nunclosed")).toBe(0);
    expect(countCompleteFileBlocks("no code at all")).toBe(0);
  });

  it("supabaseJobPayload: snake_case row, no heavy stream body, prompt capped", () => {
    const job = createJob("p12", "y".repeat(3000), 0);
    checkpointJob("p12", { step: "s", streamText: INTERRUPTED_STREAM });
    const payload = supabaseJobPayload(loadActiveJob("p12") ?? job);
    expect(payload.project_id).toBe("p12");
    expect(payload.status).toBe("running");
    expect(typeof payload.stream_chars).toBe("number");
    expect((payload.prompt as string).length).toBeLessThanOrEqual(2000);
    expect("streamText" in payload).toBe(false);
    expect("stream_text" in payload).toBe(false);
    clearJob("p12");
  });
});
