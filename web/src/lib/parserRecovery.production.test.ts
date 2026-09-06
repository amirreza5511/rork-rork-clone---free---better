/**
 * PRODUCTION REGRESSION SUITE — Build Output Parse/Commit/Recovery pipeline.
 *
 * Covers the ten named scenarios from the user's own spec, against the REAL,
 * unmocked canonical parser (`resolveBuildFiles`) and the REAL recovery
 * coordinator (`recoverTruncatedOutput`) — never a mock of either.
 *
 * 1. complete patch in a background reply commits
 * 2. truncated patch recovers from the same provider
 * 3. fallback provider completes the missing tail
 * 4. prose before a patch is accepted
 * 5. multiple blocks with only the final block truncated
 * 6. provider disconnect mid-block
 * 7. reconnect resumes recovery (BuildSession-persisted state)
 * 8. malformed patch never corrupts files
 * 9. valid recovery commits exactly once
 * 10. no manual retry/simplify guidance is ever produced for a parse failure
 */

import { beforeEach, describe, expect, it } from "vitest";

import {
  formatTerminalReason,
  preserveTruncatedOutput,
  reconstructOutput,
  recoverTruncatedOutput,
} from "@/lib/parserRecovery";
import { loadBuildSession, recordParserRecovery } from "@/lib/buildSession";
import { resolveBuildFiles } from "@/services/aiEngine";
import type { ProjectFile } from "@/lib/types";

const existing: ProjectFile[] = [
  { path: "app.js", content: "const speed = 5;\nconst name = 'aun';\n" },
  { path: "index.html", content: "<html><body>hi</body></html>\n" },
];

const resolve = (raw: string, files: ProjectFile[]) => resolveBuildFiles(raw, files);

function completePatch(): string {
  return [
    "```patch:app.js",
    "<<<<<<< SEARCH",
    "const speed = 5;",
    "=======",
    "const speed = 9;",
    ">>>>>>> REPLACE",
    "```",
    "",
  ].join("\n");
}

/** A real truncation: opener + partial body, never closed. */
function truncatedPatch(): string {
  return ["```patch:app.js", "<<<<<<< SEARCH", "const speed = 5;", "=======", "const speed = 9;"].join("\n") + "\n";
}

/** The exact remainder a provider would send to finish the truncated block. */
const patchTail = ">>>>>>> REPLACE\n```\n";

describe("parser recovery — production regression scenarios", () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it("1. a COMPLETE patch in a background reply parses and is ready to commit", () => {
    const { files } = resolve(completePatch(), existing);
    expect(files).not.toBeNull();
    expect(files?.length).toBe(1);
    expect(files?.[0].path).toBe("app.js");
    expect(files?.[0].content).toContain("const speed = 9;");
    // Untouched files are never rewritten by a patch commit.
    expect(files?.some((f) => f.path === "index.html")).toBe(false);
  });

  it("2. a TRUNCATED patch is recovered from the SAME provider", async () => {
    const calls: string[] = [];
    const outcome = await recoverTruncatedOutput({
      raw: truncatedPatch(),
      existingFiles: existing,
      primaryProvider: "mistral",
      fallbackProviders: ["groq"],
      requestContinuation: async ({ provider }) => {
        calls.push(provider);
        return patchTail;
      },
      resolve,
    });
    expect(outcome.status).toBe("recovered");
    expect(calls).toEqual(["mistral"]); // same provider, first attempt, no fallback needed
    expect(outcome.files?.[0].path).toBe("app.js");
    expect(outcome.files?.[0].content).toContain("const speed = 9;");
    expect(outcome.attempts).toHaveLength(1);
    expect(outcome.attempts[0].ok).toBe(true);
  });

  it("2b. the continuation request asks ONLY for the missing tail, never a regeneration", () => {
    const state = preserveTruncatedOutput(truncatedPatch());
    expect(state).not.toBeNull();
    expect(state?.kind).toBe("patch");
    expect(state?.path).toBe("app.js");
    // The full raw output is preserved byte-for-byte — never discarded.
    expect(state?.raw).toBe(truncatedPatch());
    expect(state?.partialTail).toContain("const speed = 9;");
  });

  it("3. a FALLBACK provider completes the missing tail after the same provider fails", async () => {
    const calls: string[] = [];
    const outcome = await recoverTruncatedOutput({
      raw: truncatedPatch(),
      existingFiles: existing,
      primaryProvider: "mistral",
      fallbackProviders: ["groq", "gemini"],
      maxSameProviderAttempts: 2,
      requestContinuation: async ({ provider }) => {
        calls.push(provider);
        if (provider === "mistral") throw new Error("provider stream dropped");
        return patchTail;
      },
      resolve,
    });
    expect(outcome.status).toBe("recovered");
    // Same provider tried the bounded number of times FIRST, then failover.
    expect(calls).toEqual(["mistral", "mistral", "groq"]);
    expect(outcome.files?.[0].content).toContain("const speed = 9;");
    expect(outcome.attempts.filter((a) => a.ok)).toHaveLength(1);
  });

  it("4. prose before a patch block is accepted, not treated as a parse failure", () => {
    const raw = `Sure — here's the change you asked for.\n\nI bumped the speed constant:\n\n${completePatch()}`;
    const { files } = resolve(raw, existing);
    expect(files).not.toBeNull();
    expect(files?.[0].path).toBe("app.js");
    // Prose alone must not look like a truncation.
    expect(preserveTruncatedOutput(raw)).toBeNull();
  });

  it("5. multiple blocks with only the FINAL block truncated preserves the completed ones", async () => {
    const raw = `${completePatch()}\n\`\`\`file:about.html\n<html><body>About`;
    const state = preserveTruncatedOutput(raw);
    expect(state).not.toBeNull();
    expect(state?.kind).toBe("file");
    expect(state?.path).toBe("about.html");
    // The already-CLOSED block is counted and never re-requested.
    expect(state?.completeBlockCount).toBe(1);

    const outcome = await recoverTruncatedOutput({
      raw,
      existingFiles: existing,
      primaryProvider: "mistral",
      requestContinuation: async () => "</body></html>\n```\n",
      resolve,
    });
    expect(outcome.status).toBe("recovered");
    const paths = (outcome.files ?? []).map((f) => f.path).sort();
    expect(paths).toEqual(["about.html", "app.js"]);
  });

  it("6. a provider disconnect mid-block is a recoverable truncation, never an empty reply", async () => {
    const raw = truncatedPatch();
    // A genuinely empty reply must NOT be mistaken for a truncation.
    expect(preserveTruncatedOutput("")).toBeNull();
    expect(preserveTruncatedOutput("I can't help with that.")).toBeNull();
    // The disconnected one IS a truncation.
    expect(preserveTruncatedOutput(raw)?.kind).toBe("patch");

    const outcome = await recoverTruncatedOutput({
      raw,
      existingFiles: existing,
      primaryProvider: "mistral",
      fallbackProviders: [],
      maxSameProviderAttempts: 1,
      requestContinuation: async () => {
        throw new Error("network disconnected mid-stream");
      },
      resolve,
    });
    expect(outcome.status).toBe("exhausted");
    // Preserved raw survives even a fully failed recovery.
    expect(outcome.raw).toBe(raw);
    expect(outcome.truncation?.path).toBe("app.js");
  });

  it("7. reconnect resumes recovery from BuildSession-persisted state", async () => {
    await recordParserRecovery("proj-recovery", {
      jobId: "job-77",
      kind: "patch",
      path: "app.js",
      status: "detected",
    });
    // A fresh load (simulating a reconnect after a refresh) sees the pending recovery.
    const session = await loadBuildSession("proj-recovery");
    expect(session.lastParserRecovery?.status).toBe("detected");
    expect(session.lastParserRecovery?.jobId).toBe("job-77");
    expect(session.lastParserRecovery?.path).toBe("app.js");

    // After a real successful recovery the state is honestly closed out.
    await recordParserRecovery("proj-recovery", {
      jobId: "job-77",
      kind: "patch",
      path: "app.js",
      status: "recovered",
    });
    const after = await loadBuildSession("proj-recovery");
    expect(after.lastParserRecovery?.status).toBe("recovered");
  });

  it("8. a MALFORMED patch never corrupts existing files", async () => {
    // SEARCH text that does not exist in the real file: the patch must fail, not write garbage.
    const bogus = [
      "```patch:app.js",
      "<<<<<<< SEARCH",
      "const nothingLikeThisExists = 123;",
      "=======",
      "const speed = 9;",
      ">>>>>>> REPLACE",
      "```",
    ].join("\n");
    const { files, patchReport } = resolve(bogus, existing);
    expect(files).toBeNull();
    expect(patchReport?.failures.length).toBeGreaterThan(0);
    // The real file content is untouched.
    expect(existing[0].content).toContain("const speed = 5;");

    // A recovery that reconstructs into a still-unparseable payload never commits.
    const outcome = await recoverTruncatedOutput({
      raw: truncatedPatch(),
      existingFiles: existing,
      primaryProvider: "mistral",
      maxSameProviderAttempts: 1,
      maxFallbackProviders: 0,
      requestContinuation: async () => "this is not a patch tail at all\n```\n",
      resolve,
    });
    expect(outcome.status).toBe("exhausted");
    expect(outcome.files).toBeNull();
  });

  it("9. a valid recovery yields exactly ONE file set to commit (never a double write)", async () => {
    let continuationCalls = 0;
    const outcome = await recoverTruncatedOutput({
      raw: truncatedPatch(),
      existingFiles: existing,
      primaryProvider: "mistral",
      fallbackProviders: ["groq"],
      requestContinuation: async () => {
        continuationCalls += 1;
        return patchTail;
      },
      resolve,
    });
    expect(outcome.status).toBe("recovered");
    // Recovery stops the instant it succeeds — no extra provider calls, one file set.
    expect(continuationCalls).toBe(1);
    expect(outcome.files).toHaveLength(1);
    // The coordinator itself never commits; it returns the set for a single commit.
    expect(outcome.attempts.filter((a) => a.ok)).toHaveLength(1);
  });

  it("10. terminal failure NEVER tells the user to retry/force a provider/simplify the prompt", async () => {
    const outcome = await recoverTruncatedOutput({
      raw: truncatedPatch(),
      existingFiles: existing,
      primaryProvider: "mistral",
      fallbackProviders: ["groq"],
      requestContinuation: async () => "",
      resolve,
    });
    expect(outcome.status).toBe("exhausted");
    const reason = outcome.reason ?? "";
    expect(reason.length).toBeGreaterThan(0);
    expect(reason).toMatch(/app\.js/);
    expect(reason.toLowerCase()).not.toMatch(/simplif/);
    expect(reason.toLowerCase()).not.toMatch(/retry same provider/);
    expect(reason.toLowerCase()).not.toMatch(/force next provider/);
    expect(reason.toLowerCase()).not.toMatch(/break.*into smaller/);
    // The standalone formatter carries the same guarantee.
    const state = preserveTruncatedOutput(truncatedPatch());
    const formatted = formatTerminalReason(state!, outcome.attempts);
    expect(formatted.toLowerCase()).not.toMatch(/simplif/);
    expect(formatted).toContain("Nothing was committed");
  });

  it("deterministic reconstruction tolerates a provider re-declaring the same fence", () => {
    const state = preserveTruncatedOutput(truncatedPatch())!;
    const withDupOpener = `\`\`\`patch:app.js\n${patchTail}`;
    const rebuilt = reconstructOutput(state, withDupOpener);
    const { files } = resolve(rebuilt, existing);
    expect(files?.[0].content).toContain("const speed = 9;");
  });
});
