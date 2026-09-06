/**
 * PRODUCTION-PATH REGRESSION SUITE (mobile parity) — the three remaining
 * truncation call sites.
 *
 * Mirrors web/src/lib/parserRecoveryCallSites.production.test.ts scenario for
 * scenario, proving Expo/Web parity for the three real call sites that used to
 * report a truncated reply as an unrecoverable failure:
 *
 *  1. silent-repair failure   — a self-fix round's reply is cut off mid-block
 *  2. empty-after-retries     — the foreground build's reply is cut off mid-block
 *  3. provider-disconnect     — the stream drops mid-block, leaving partial output
 *
 * Real canonical parser (`resolveBuildFiles`), real coordinator
 * (`recoverTruncatedOutput`), real BuildSession persistence — nothing mocked
 * except AsyncStorage, which has no React Native runtime here.
 */

import { describe, expect, test, mock, beforeEach } from "bun:test";

const store = new Map<string, string>();
mock.module("@react-native-async-storage/async-storage", () => ({
  default: {
    getItem: async (k: string) => store.get(k) ?? null,
    setItem: async (k: string, v: string) => {
      store.set(k, v);
    },
    removeItem: async (k: string) => {
      store.delete(k);
    },
  },
}));

import type { ProjectFile } from "@/lib/buildProjects";
import { formatTerminalReason, preserveTruncatedOutput, recoverTruncatedOutput } from "@/lib/parserRecovery";
import { loadBuildSession, recordParserRecovery, PRESERVED_RAW_LIMIT } from "@/lib/buildSession";
import { resolveBuildFiles } from "@/lib/surgicalEdits";

const existing: ProjectFile[] = [
  { path: "app.js", content: "const speed = 5;\nconst name = 'aun';\n" },
  { path: "index.html", content: "<html><body>hi</body></html>\n" },
];

const resolve = (raw: string, files: ProjectFile[]) => resolveBuildFiles(raw, files);

function truncatedPatch(path = "app.js"): string {
  return ["```patch:" + path, "<<<<<<< SEARCH", "const speed = 5;", "=======", "const speed = 9;"].join("\n") + "\n";
}
const patchTail = ">>>>>>> REPLACE\n```\n";

function truncatedFile(path = "about.html"): string {
  return ["```file:" + path, "<html>", "<body>", "<h1>About us</h1>"].join("\n") + "\n";
}
const fileTail = "</body>\n</html>\n```\n";

async function runCallSite(options: {
  raw: string;
  baseFiles: ProjectFile[];
  label: string;
  continuations: (string | Error)[];
  projectId: string;
}): Promise<{
  files: ProjectFile[] | null;
  reason: string | null;
  providersTried: string[];
  continuationCalls: number;
}> {
  const state = preserveTruncatedOutput(options.raw);
  const providersTried: string[] = [];
  let continuationCalls = 0;
  if (!state) return { files: null, reason: null, providersTried, continuationCalls };

  await recordParserRecovery(options.projectId, {
    jobId: options.label,
    kind: state.kind,
    path: state.path,
    status: "detected",
    attempts: 0,
    provider: null,
    preservedRaw: options.raw.slice(-PRESERVED_RAW_LIMIT),
  });

  const queue = [...options.continuations];
  const outcome = await recoverTruncatedOutput({
    raw: options.raw,
    existingFiles: options.baseFiles,
    primaryProvider: "same provider",
    fallbackProviders: ["next provider"],
    maxSameProviderAttempts: 2,
    maxFallbackProviders: 1,
    resolve,
    requestContinuation: async ({ provider }) => {
      providersTried.push(provider);
      continuationCalls += 1;
      const next = queue.shift();
      if (next instanceof Error) throw next;
      return next ?? "";
    },
  });

  await recordParserRecovery(options.projectId, {
    jobId: options.label,
    kind: state.kind,
    path: state.path,
    status: outcome.status === "recovered" ? "recovered" : "gave_up",
    attempts: outcome.attempts.length,
    provider: null,
    preservedRaw: outcome.status === "recovered" ? "" : options.raw.slice(-PRESERVED_RAW_LIMIT),
  });

  return { files: outcome.files, reason: outcome.reason, providersTried, continuationCalls };
}

describe("parser recovery (mobile parity) — the three remaining production call sites", () => {
  beforeEach(() => {
    store.clear();
  });

  // ---------------------------------------------------------------- call site 1
  test("call site 1: a repair round cut off mid-patch is recovered", async () => {
    const candidate: ProjectFile[] = [{ path: "app.js", content: "const speed = 5;\n" }];
    const result = await runCallSite({
      raw: truncatedPatch(),
      baseFiles: candidate,
      label: "silent-repair-1",
      continuations: [patchTail],
      projectId: "p-repair",
    });
    expect(result.files).not.toBeNull();
    expect(result.files?.[0]?.content).toContain("const speed = 9;");
    expect(result.providersTried).toEqual(["same provider"]);
  });

  test("call site 1: a repair round that genuinely made no changes is not a truncation", async () => {
    const result = await runCallSite({
      raw: "The errors are already fixed; no file changes are needed.",
      baseFiles: existing,
      label: "silent-repair-2",
      continuations: [],
      projectId: "p-repair-2",
    });
    expect(result.files).toBeNull();
    expect(result.continuationCalls).toBe(0);
    const session = await loadBuildSession("p-repair-2");
    expect(session.lastParserRecovery).toBeNull();
  });

  test("call site 1: gives up honestly without asking the user to simplify", async () => {
    const result = await runCallSite({
      raw: truncatedPatch(),
      baseFiles: existing,
      label: "silent-repair-3",
      continuations: ["", "", "still not a closing fence"],
      projectId: "p-repair-3",
    });
    expect(result.files).toBeNull();
    expect(result.reason?.toLowerCase()).not.toContain("simplify");
    expect(result.reason).toContain("app.js");
    const session = await loadBuildSession("p-repair-3");
    expect(session.lastParserRecovery?.status).toBe("gave_up");
    expect(session.lastParserRecovery?.attempts).toBe(3);
  });

  // ---------------------------------------------------------------- call site 2
  test("call site 2: a foreground reply cut off mid-file is never reported as empty", async () => {
    const result = await runCallSite({
      raw: truncatedFile(),
      baseFiles: existing,
      label: "foreground-build",
      continuations: [fileTail],
      projectId: "p-fg",
    });
    expect(result.files).not.toBeNull();
    expect(result.files?.some((f) => f.path === "about.html")).toBe(true);
    expect(result.files?.[0]?.content).toContain("</html>");
  });

  test("call site 2: already-complete blocks are preserved when only the last is truncated", async () => {
    const raw = ["```file:done.html", "<h1>Done</h1>", "```", "", truncatedFile()].join("\n");
    const result = await runCallSite({
      raw,
      baseFiles: existing,
      label: "foreground-build-multi",
      continuations: [fileTail],
      projectId: "p-fg-multi",
    });
    const paths = (result.files ?? []).map((f) => f.path);
    expect(paths).toContain("done.html");
    expect(paths).toContain("about.html");
  });

  test("call site 2: a genuinely empty reply stays empty, never a recoverable truncation", async () => {
    const result = await runCallSite({
      raw: "",
      baseFiles: existing,
      label: "foreground-build-empty",
      continuations: [],
      projectId: "p-fg-empty",
    });
    expect(result.files).toBeNull();
    expect(result.continuationCalls).toBe(0);
  });

  test("call site 2: a resumable recovery record survives for a reconnect to continue", async () => {
    await runCallSite({
      raw: truncatedFile(),
      baseFiles: existing,
      label: "foreground-build-resume",
      continuations: [new Error("network dropped"), new Error("network dropped again"), ""],
      projectId: "p-fg-resume",
    });
    const session = await loadBuildSession("p-fg-resume");
    expect(session.lastParserRecovery?.status).toBe("gave_up");
    expect(session.lastParserRecovery?.kind).toBe("file");
    expect(session.lastParserRecovery?.path).toBe("about.html");
    expect(session.lastParserRecovery?.preservedRaw).toContain("About us");
  });

  // ---------------------------------------------------------------- call site 3
  test("call site 3: a partial stream after a disconnect is salvaged, not discarded", async () => {
    const result = await runCallSite({
      raw: truncatedPatch(),
      baseFiles: existing,
      label: "provider-disconnect",
      continuations: [patchTail],
      projectId: "p-disc",
    });
    expect(result.files).not.toBeNull();
    expect(result.files?.[0]?.content).toContain("const speed = 9;");
  });

  test("call site 3: fails over to the next provider when the same one keeps dropping", async () => {
    const result = await runCallSite({
      raw: truncatedPatch(),
      baseFiles: existing,
      label: "provider-disconnect-failover",
      continuations: [new Error("stream closed"), new Error("stream closed"), patchTail],
      projectId: "p-disc-failover",
    });
    expect(result.files).not.toBeNull();
    expect(result.providersTried).toEqual(["same provider", "same provider", "next provider"]);
    const session = await loadBuildSession("p-disc-failover");
    expect(session.lastParserRecovery?.status).toBe("recovered");
    expect(session.lastParserRecovery?.attempts).toBe(3);
  });

  test("call site 3: commits exactly once — one recovery, one validated file set", async () => {
    const result = await runCallSite({
      raw: truncatedPatch(),
      baseFiles: existing,
      label: "provider-disconnect-once",
      continuations: [patchTail, patchTail],
      projectId: "p-disc-once",
    });
    expect(result.continuationCalls).toBe(1);
    expect(result.files).toHaveLength(1);
  });

  test("call site 3: a disconnect with no partial output at all is not a recovery case", async () => {
    const result = await runCallSite({
      raw: "",
      baseFiles: existing,
      label: "provider-disconnect-nothing",
      continuations: [patchTail],
      projectId: "p-disc-nothing",
    });
    expect(result.files).toBeNull();
    expect(result.continuationCalls).toBe(0);
  });

  test("call site 3: a garbage continuation never corrupts real files", async () => {
    const result = await runCallSite({
      raw: truncatedPatch(),
      baseFiles: existing,
      label: "provider-disconnect-garbage",
      continuations: ["totally unrelated prose", "more prose", "still prose"],
      projectId: "p-disc-garbage",
    });
    expect(result.files).toBeNull();
    expect(existing[0].content).toBe("const speed = 5;\nconst name = 'aun';\n");
  });

  // ------------------------------------------------------------- shared honesty
  test("no call site's terminal reason offers manual retry/force-provider/simplify", () => {
    const state = preserveTruncatedOutput(truncatedPatch());
    expect(state).not.toBeNull();
    const reason = formatTerminalReason(state!, [
      { provider: "same provider", ok: false, error: "stream closed" },
      { provider: "next provider", ok: false, error: "empty continuation" },
    ]);
    const lowered = reason.toLowerCase();
    expect(lowered).not.toContain("simplify");
    expect(lowered).not.toContain("retry same provider");
    expect(lowered).not.toContain("force next provider");
    expect(reason).toContain("Nothing was committed");
  });
});
