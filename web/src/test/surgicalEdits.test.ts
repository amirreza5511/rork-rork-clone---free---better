/**
 * Regression tests for surgical edits (targeted SEARCH/REPLACE patches).
 *
 * Contract pinned here:
 *  - A hunk applies only on an EXACTLY-ONCE match (whitespace-tolerant line
 *    match is the only fallback); zero or multiple matches fail honestly
 *  - Per-file atomicity: one failing hunk leaves that file completely untouched
 *  - Patches never create files
 *  - Full ```file: blocks always win over a patch for the same path
 *  - resolveBuildFiles merges full files + patched files into one commit list
 */
import { describe, expect, it } from "vitest";

import {
  applyHunk,
  applySurgicalPatches,
  mergePatchedFiles,
  parseSurgicalPatches,
} from "@/lib/surgicalEdits";
import { resolveBuildFiles } from "@/services/aiEngine";

const patchBlock = (path: string, search: string, replace: string): string =>
  "```patch:" + path + "\n<<<<<<< SEARCH\n" + search + "\n=======\n" + replace + "\n>>>>>>> REPLACE\n```";

describe("parseSurgicalPatches", () => {
  it("parses a single hunk with its path", () => {
    const raw = "Tweak the speed.\n" + patchBlock("js/game.js", "const speed = 5;", "const speed = 8;");
    const patches = parseSurgicalPatches(raw);
    expect(patches).toHaveLength(1);
    expect(patches[0].path).toBe("js/game.js");
    expect(patches[0].hunks).toEqual([{ search: "const speed = 5;", replace: "const speed = 8;" }]);
  });

  it("parses multiple hunks in one fence and merges fences for the same path", () => {
    const raw =
      "```patch:app.js\n<<<<<<< SEARCH\nlet a = 1;\n=======\nlet a = 2;\n>>>>>>> REPLACE\n<<<<<<< SEARCH\nlet b = 3;\n=======\nlet b = 4;\n>>>>>>> REPLACE\n```\n" +
      patchBlock("app.js", "let c = 5;", "let c = 6;");
    const patches = parseSurgicalPatches(raw);
    expect(patches).toHaveLength(1);
    expect(patches[0].hunks).toHaveLength(3);
  });

  it("supports deletion (empty REPLACE) and normalizes ./ paths; malformed blocks are ignored", () => {
    const del = "```patch:./styles.css\n<<<<<<< SEARCH\n.old-rule { color: red; }\n=======\n\n>>>>>>> REPLACE\n```";
    const patches = parseSurgicalPatches(del);
    expect(patches[0].path).toBe("styles.css");
    expect(patches[0].hunks[0].replace).toBe("");
    expect(parseSurgicalPatches("```patch:x.js\nno markers here\n```")).toHaveLength(0);
  });
});

describe("applyHunk", () => {
  it("replaces an exact unique match", () => {
    const out = applyHunk("a\nconst speed = 5;\nb", { search: "const speed = 5;", replace: "const speed = 8;" });
    expect(out.ok).toBe(true);
    if (out.ok) expect(out.content).toBe("a\nconst speed = 8;\nb");
  });

  it("fails honestly on ambiguous (multiple) matches", () => {
    const out = applyHunk("x = 1;\nx = 1;", { search: "x = 1;", replace: "x = 2;" });
    expect(out.ok).toBe(false);
    if (!out.ok) expect(out.reason).toContain("ambiguous");
  });

  it("fails honestly when the text is not found", () => {
    const out = applyHunk("hello", { search: "goodbye", replace: "farewell" });
    expect(out.ok).toBe(false);
    if (!out.ok) expect(out.reason).toContain("not found");
  });

  it("whitespace-tolerant fallback: SEARCH copied with trailing whitespace the file lacks still applies", () => {
    const content = "line1\nconst speed = 5;\nline3";
    const out = applyHunk(content, { search: "const speed = 5;   ", replace: "const speed = 8;" });
    expect(out.ok).toBe(true);
    if (out.ok) expect(out.content).toBe("line1\nconst speed = 8;\nline3");
  });
});

describe("applySurgicalPatches — per-file atomicity", () => {
  const files = [
    { path: "app.js", content: "let a = 1;\nlet b = 2;\nlet c = 3;" },
    { path: "index.html", content: "<h1>Hi</h1>" },
  ];

  it("applies all hunks of a file and counts them", () => {
    const res = applySurgicalPatches(files, [
      { path: "app.js", hunks: [{ search: "let a = 1;", replace: "let a = 10;" }, { search: "let c = 3;", replace: "let c = 30;" }] },
    ]);
    expect(res.failures).toHaveLength(0);
    expect(res.hunksApplied).toBe(2);
    expect(res.files[0].content).toBe("let a = 10;\nlet b = 2;\nlet c = 30;");
  });

  it("one failing hunk leaves the WHOLE file untouched (never half-patched)", () => {
    const res = applySurgicalPatches(files, [
      { path: "app.js", hunks: [{ search: "let a = 1;", replace: "let a = 10;" }, { search: "does not exist", replace: "x" }] },
    ]);
    expect(res.files).toHaveLength(0);
    expect(res.failures[0].path).toBe("app.js");
    expect(res.failures[0].reason).toContain("hunk 2/2");
  });

  it("patches never create files", () => {
    const res = applySurgicalPatches(files, [{ path: "new.js", hunks: [{ search: "a", replace: "b" }] }]);
    expect(res.files).toHaveLength(0);
    expect(res.failures[0].reason).toContain("does not exist");
  });
});

describe("mergePatchedFiles + resolveBuildFiles", () => {
  const existing = [{ path: "app.js", content: "const speed = 5;\nrun();" }];

  it("full file blocks win over a patch for the same path", () => {
    const { files, report } = mergePatchedFiles(
      [{ path: "app.js", content: "FULL REWRITE" }],
      existing,
      [{ path: "app.js", hunks: [{ search: "const speed = 5;", replace: "const speed = 8;" }] }],
    );
    expect(files).toEqual([{ path: "app.js", content: "FULL REWRITE" }]);
    expect(report?.patchedPaths).toHaveLength(0);
  });

  it("no patches → report is null and full files pass through unchanged", () => {
    const { files, report } = mergePatchedFiles([{ path: "a.js", content: "x" }], existing, []);
    expect(files).toEqual([{ path: "a.js", content: "x" }]);
    expect(report).toBeNull();
  });

  it("resolveBuildFiles end-to-end: file block + patch block combine into one commit list", () => {
    const raw =
      "Small tweak plus a new file.\n" +
      "```file:styles.css\nbody { margin: 0; }\n```\n" +
      patchBlock("app.js", "const speed = 5;", "const speed = 8;");
    const { files, commentary, patchReport } = resolveBuildFiles(raw, existing);
    expect(files?.map((f) => f.path).sort()).toEqual(["app.js", "styles.css"]);
    expect(files?.find((f) => f.path === "app.js")?.content).toBe("const speed = 8;\nrun();");
    expect(patchReport?.hunksApplied).toBe(1);
    expect(commentary).toContain("Small tweak");
    expect(commentary).not.toContain("SEARCH");
  });

  it("resolveBuildFiles: a failed patch is reported and commits nothing for that file", () => {
    const raw = patchBlock("app.js", "nonexistent line", "whatever");
    const { files, patchReport } = resolveBuildFiles(raw, existing);
    expect(files).toBeNull();
    expect(patchReport?.failures).toHaveLength(1);
    expect(patchReport?.failures[0].reason).toContain("not found");
  });

  it("resolveBuildFiles without any patches behaves exactly like before (regression)", () => {
    const raw = "Done.\n```file:index.html\n<h1>App</h1>\n```";
    const { files, patchReport } = resolveBuildFiles(raw, existing);
    expect(files).toEqual([{ path: "index.html", content: "<h1>App</h1>" }]);
    expect(patchReport).toBeNull();
  });
});
