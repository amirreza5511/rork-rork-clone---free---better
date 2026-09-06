/**
 * Regression tests for COMPANION-SERVER background builds (Phase 25).
 *
 * Pins the contract between the browser and the companion job runner
 * (companion/aun-companion.mjs — the pure decision rules are mirrored in
 * web/src/lib/serverJobs.ts and MUST stay in sync):
 *
 *  - refresh/close: the build runs server-side, so closing the browser never
 *    stops it; the local checkpoint stores the serverJobId
 *  - reconnect: reopening the workspace maps every possible server-job state
 *    to exactly one action — attach (never restart), commit once, report
 *    failure, or fall back to the local browser flow
 *  - duplicate prevention: the same job id is NEVER restarted by a second
 *    create request (refresh-resend safe)
 *  - server restart recovery: interrupted jobs resume on boot, closed jobs
 *    keep their verdict
 */
import { describe, expect, it } from "vitest";

import {
  bootRecoveryAction,
  duplicateDecision,
  reattachAction,
  type ServerJob,
  type ServerJobStatus,
} from "@/lib/serverJobs";
import { checkpointJob, clearJob, createJob, loadActiveJob } from "@/lib/jobs";

function serverJob(status: ServerJobStatus): ServerJob {
  return {
    id: "sjob_test",
    projectId: "p1",
    status,
    step: "step",
    provider: "Groq",
    retries: 1,
    logs: [],
    outputChars: 10,
    outputTail: "tail",
    fileCount: 0,
    error: status === "failed" ? "boom" : "",
    createdAt: Date.now(),
    updatedAt: Date.now(),
  };
}

describe("duplicate prevention (mirror of companion POST /jobs)", () => {
  it("a brand-new id is created", () => {
    expect(duplicateDecision(undefined)).toBe("create");
  });

  it("an existing id is NEVER restarted — every status reattaches", () => {
    const statuses: ServerJobStatus[] = ["queued", "running", "completed", "failed", "cancelled"];
    for (const s of statuses) expect(duplicateDecision(s)).toBe("reuse");
  });
});

describe("server restart recovery (mirror of companion boot loop)", () => {
  it("jobs interrupted by a server restart resume automatically", () => {
    expect(bootRecoveryAction("running")).toBe("resume");
    expect(bootRecoveryAction("queued")).toBe("resume");
  });

  it("closed jobs keep their verdict forever — never re-executed on boot", () => {
    expect(bootRecoveryAction("completed")).toBe("keep");
    expect(bootRecoveryAction("failed")).toBe("keep");
    expect(bootRecoveryAction("cancelled")).toBe("keep");
  });
});

describe("browser DISCONNECT → RECONNECT: every server state maps to one action", () => {
  it("job still executing server-side → attach read-only, never restart", () => {
    expect(reattachAction(serverJob("running"))).toBe("attach");
    expect(reattachAction(serverJob("queued"))).toBe("attach");
  });

  it("job finished while the browser was closed → collect and commit once", () => {
    expect(reattachAction(serverJob("completed"))).toBe("commit");
  });

  it("job failed / cancelled → honest report, no silent restart", () => {
    expect(reattachAction(serverJob("failed"))).toBe("failed");
    expect(reattachAction(serverJob("cancelled"))).toBe("cancelled");
  });

  it("job unknown on the server → the in-browser flow remains the fallback", () => {
    expect(reattachAction(null)).toBe("fallback-local");
  });
});

describe("REFRESH DURING SERVER BUILD: local checkpoint carries the server job id", () => {
  it("serverJobId survives a 'reload' so the workspace reattaches to the SAME job", () => {
    createJob("psrv", "build a big dashboard", 0);
    checkpointJob("psrv", { serverJobId: "sjob_abc123", step: "background job running on companion server" });
    // "reload": nothing in memory except the persisted store
    const job = loadActiveJob("psrv");
    expect(job?.serverJobId).toBe("sjob_abc123");
    clearJob("psrv");
  });

  it("a job without serverJobId keeps the plain local resume path", () => {
    createJob("ploc", "build x", 0);
    expect(loadActiveJob("ploc")?.serverJobId).toBeUndefined();
    clearJob("ploc");
  });
});
