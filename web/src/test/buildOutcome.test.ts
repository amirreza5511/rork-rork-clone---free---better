/**
 * Regression tests for the "pipeline reports success but no files applied" bug:
 * - parser must only count COMPLETE file blocks (an unclosed streaming fence is
 *   not a file and must never be reported as one)
 * - a text-only reply in an automatic fix round is NOT a failed build — the
 *   original build already committed; recovery UI must not appear
 * - "No files were generated" recovery UX is reserved for real user-initiated
 *   build requests that produced no complete file blocks
 */
import { describe, expect, it } from "vitest";

import { classifyBuildOutcome } from "@/lib/buildOutcome";
import { parseBuildOutput } from "@/services/aiEngine";

describe("parseBuildOutput: what counts as a real file block", () => {
  it("counts complete file blocks with their paths", () => {
    const raw = [
      "Built a counter app.",
      "```file:index.html\n<html></html>\n```",
      "```file:app.js\nvar x=1\n```",
    ].join("\n");
    const { files } = parseBuildOutput(raw);
    expect(files).not.toBeNull();
    expect(files?.map((f) => f.path)).toEqual(["index.html", "app.js"]);
  });

  it("an UNCLOSED fence (stream cut mid-file) is NOT a file — files must be null", () => {
    const raw = "Building…\n```file:index.html\n<html><body>truncated mid-stre";
    const { files } = parseBuildOutput(raw);
    expect(files).toBeNull();
  });

  it("text-only reply → files null, commentary preserved", () => {
    const { files, commentary } = parseBuildOutput("Here is how you could approach that idea…");
    expect(files).toBeNull();
    expect(commentary).toContain("approach");
  });

  it("legacy single ```html fence still maps to index.html", () => {
    const { files } = parseBuildOutput("```html\n<html><body>ok</body></html>\n```");
    expect(files?.[0].path).toBe("index.html");
    expect(files?.[0].content).toContain("ok");
  });

  it("a code EXAMPLE in a plain ```js fence is not a file", () => {
    const { files } = parseBuildOutput("Example:\n```js\nconsole.log(1)\n```");
    expect(files).toBeNull();
  });
});

describe("classifyBuildOutcome: UI verdict can never contradict the pipeline", () => {
  it("files parsed → committed", () => {
    expect(classifyBuildOutcome({ hasFiles: true, rawTrimmed: "done", chatOnly: false, fixRound: 0 })).toBe("committed");
  });

  it("chat mode text reply → chat-reply (not a failure)", () => {
    expect(classifyBuildOutcome({ hasFiles: false, rawTrimmed: "Sure! Here's the answer.", chatOnly: true, fixRound: 0 })).toBe("chat-reply");
  });

  it("THE BUG: automatic fix round replying text-only is NOT 'no files generated'", () => {
    expect(classifyBuildOutcome({ hasFiles: false, rawTrimmed: "Everything looks correct, no changes needed.", chatOnly: false, fixRound: 1 })).toBe(
      "fix-round-no-changes",
    );
    expect(classifyBuildOutcome({ hasFiles: false, rawTrimmed: "", chatOnly: false, fixRound: 2 })).toBe("fix-round-no-changes");
  });

  it("user build request with text-only reply → text-only-failure (recovery UI shown)", () => {
    expect(classifyBuildOutcome({ hasFiles: false, rawTrimmed: "I would suggest using a grid layout…", chatOnly: false, fixRound: 0 })).toBe(
      "text-only-failure",
    );
  });

  it("user build request with empty reply → empty-failure", () => {
    expect(classifyBuildOutcome({ hasFiles: false, rawTrimmed: "", chatOnly: false, fixRound: 0 })).toBe("empty-failure");
  });

  it("fix round WITH files still commits normally", () => {
    expect(classifyBuildOutcome({ hasFiles: true, rawTrimmed: "fixed", chatOnly: false, fixRound: 1 })).toBe("committed");
  });
});
