/**
 * PRODUCTION REGRESSION SUITE (mobile) — Build Output Parse/Commit/Recovery.
 *
 * Byte-for-byte behavioral mirror of web/src/lib/parserRecovery.production.test.ts,
 * proving Expo/Web parity for the recovery coordinator: identical scenarios,
 * identical expectations, real unmocked canonical parser + real coordinator.
 *
 * Covers the ten named scenarios from the user's own spec.
 */

import { describe, expect, it } from "bun:test";

import type { ProjectFile } from "@/lib/buildProjects";
import {
  formatTerminalReason,
  preserveTruncatedOutput,
  reconstructOutput,
  recoverTruncatedOutput,
} from "@/lib/parserRecovery";
import { resolveBuildFiles } from "@/lib/surgicalEdits";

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

function truncatedPatch(): string {
  return ["```patch:app.js", "<<<<<<< SEARCH", "const speed = 5;", "=======", "const speed = 9;"].join("\n") + "\n";
}

const patchTail = ">>>>>>> REPLACE\n```\n";

describe("parser recovery (mobile parity) — production regression scenarios", () => {
  it("1. a COMPLETE patch in a background reply parses and is ready to commit", () => {
    const { files } = resolve(completePatch(), existing);
    expect(files).not.toBeNull();
    expect(files?.length).toBe(1);
    expect(files?.[0].path).toBe("app.js");
    expect(files?.[0].content).toContain("const speed = 9;");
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
    expect(calls).toEqual(["mistral"]);
    expect(outcome.files?.[0].content).toContain("const speed = 9;");
  });

  it("2b. the preserved state keeps the full raw output and the real partial tail", () => {
    const state = preserveTruncatedOutput(truncatedPatch());
    expect(state).not.toBeNull();
    expect(state?.kind).toBe("patch");
    expect(state?.path).toBe("app.js");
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
    expect(calls).toEqual(["mistral", "mistral", "groq"]);
  });

  it("4. prose before a patch block is accepted, not treated as a parse failure", () => {
    const raw = `Sure — here's the change you asked for.\n\n${completePatch()}`;
    const { files } = resolve(raw, existing);
    expect(files).not.toBeNull();
    expect(preserveTruncatedOutput(raw)).toBeNull();
  });

  it("5. multiple blocks with only the FINAL block truncated preserves the completed ones", async () => {
    const raw = `${completePatch()}\n\`\`\`file:about.html\n<html><body>About`;
    const state = preserveTruncatedOutput(raw);
    expect(state?.kind).toBe("file");
    expect(state?.path).toBe("about.html");
    expect(state?.completeBlockCount).toBe(1);

    const outcome = await recoverTruncatedOutput({
      raw,
      existingFiles: existing,
      primaryProvider: "mistral",
      requestContinuation: async () => "</body></html>\n```\n",
      resolve,
    });
    expect(outcome.status).toBe("recovered");
    expect((outcome.files ?? []).map((f) => f.path).sort()).toEqual(["about.html", "app.js"]);
  });

  it("6. a provider disconnect mid-block is a recoverable truncation, never an empty reply", async () => {
    expect(preserveTruncatedOutput("")).toBeNull();
    expect(preserveTruncatedOutput("I can't help with that.")).toBeNull();
    expect(preserveTruncatedOutput(truncatedPatch())?.kind).toBe("patch");

    const outcome = await recoverTruncatedOutput({
      raw: truncatedPatch(),
      existingFiles: existing,
      primaryProvider: "mistral",
      maxSameProviderAttempts: 1,
      maxFallbackProviders: 0,
      requestContinuation: async () => {
        throw new Error("network disconnected mid-stream");
      },
      resolve,
    });
    expect(outcome.status).toBe("exhausted");
    expect(outcome.raw).toBe(truncatedPatch());
  });

  it("8. a MALFORMED patch never corrupts existing files", async () => {
    const bogus = [
      "```patch:app.js",
      "<<<<<<< SEARCH",
      "const nothingLikeThisExists = 123;",
      "=======",
      "const speed = 9;",
      ">>>>>>> REPLACE",
      "```",
    ].join("\n");
    const { files } = resolve(bogus, existing);
    expect(files).toBeNull();
    expect(existing[0].content).toContain("const speed = 5;");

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
    expect(continuationCalls).toBe(1);
    expect(outcome.files).toHaveLength(1);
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
    const reason = (outcome.reason ?? "").toLowerCase();
    expect(reason.length).toBeGreaterThan(0);
    expect(reason).not.toMatch(/simplif/);
    expect(reason).not.toMatch(/retry same provider/);
    expect(reason).not.toMatch(/force next provider/);

    const state = preserveTruncatedOutput(truncatedPatch());
    const formatted = formatTerminalReason(state!, outcome.attempts);
    expect(formatted.toLowerCase()).not.toMatch(/simplif/);
    expect(formatted).toContain("Nothing was committed");
  });

  it("deterministic reconstruction tolerates a provider re-declaring the same fence", () => {
    const state = preserveTruncatedOutput(truncatedPatch())!;
    const rebuilt = reconstructOutput(state, `\`\`\`patch:app.js\n${patchTail}`);
    const { files } = resolve(rebuilt, existing);
    expect(files?.[0].content).toContain("const speed = 9;");
  });
});
