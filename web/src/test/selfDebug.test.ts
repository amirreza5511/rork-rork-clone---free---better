/**
 * Phase 4 — Evidence-First Smart Self-Debugger regression tests.
 * Pins the classifier, the confidence gate, the patch rules (no repeat fix,
 * 3-round hard stop, rollback on worse), verification, and the report format.
 */
import { describe, expect, it } from "vitest";

import type { DebugEvidence, DebugSession, Diagnosis } from "@/lib/selfDebug";
import {
  CONFIDENCE_THRESHOLD,
  MAX_DEBUG_ROUNDS,
  beginRound,
  buildDebugPrompt,
  classifyFailure,
  compareFailures,
  createDebugSession,
  decideDebugAction,
  failureSignature,
  formatDebugReport,
  normalizeError,
  recordVerification,
} from "@/lib/selfDebug";

const files = (
  ...fs: { path: string; content: string }[]
): { path: string; content: string }[] => fs;

function ev(partial: Partial<DebugEvidence>): DebugEvidence {
  return {
    errors: [],
    consoleLogs: [],
    whiteScreen: false,
    files: [],
    ...partial,
  };
}

/* ------------------------------------------------------------------ */
/* Classifier — the plan's classic scenarios                           */
/* ------------------------------------------------------------------ */

describe("classifier — evidence-first categories", () => {
  it('classifies the classic "Unexpected token <" as html-instead-of-script with high confidence', () => {
    const d = classifyFailure(
      ev({
        errors: ["Uncaught SyntaxError: Unexpected token '<' [app.js:1]"],
        files: files(
          { path: "index.html", content: '<html><script src="js/app.js"></script></html>' },
          { path: "js/app.js", content: "console.log(1)" },
        ),
      }),
    );
    expect(d.category).toBe("html-instead-of-script");
    expect(d.confidence).toBeGreaterThanOrEqual(CONFIDENCE_THRESHOLD);
    expect(d.filesInvolved).toContain("index.html");
  });

  it("HTML served for a script: the failed .js network call appears in the evidence", () => {
    const d = classifyFailure(
      ev({
        errors: ["Unexpected token '<'"],
        consoleLogs: [{ level: "error", message: "Network call failed: 404 Not Found for https://cdn.example.com/lib/vendor.js" }],
        files: files({ path: "index.html", content: '<script src="https://cdn.example.com/lib/vendor.js"></script>' }),
      }),
    );
    expect(d.category).toBe("html-instead-of-script");
    expect(d.evidence.some((e) => e.includes("vendor.js"))).toBe(true);
    expect(d.filesInvolved).toContain("index.html");
  });

  it("wrong import path → module-resolution, importer file named as involved", () => {
    const d = classifyFailure(
      ev({
        errors: ['Failed to resolve module specifier "./utls.js" [main.js:2]'],
        files: files(
          { path: "main.js", content: 'import { x } from "./utls.js";' },
          { path: "utils.js", content: "export const x = 1;" },
          { path: "index.html", content: "<html></html>" },
        ),
      }),
    );
    expect(d.category).toBe("module-resolution");
    expect(d.filesInvolved).toContain("main.js");
    expect(d.filesNotInvolved).toContain("index.html");
  });

  it("missing mount point: null DOM access + id provably absent from every html file", () => {
    const d = classifyFailure(
      ev({
        errors: ["TypeError: Cannot read properties of null (reading 'appendChild') [app.js:10]"],
        files: files(
          { path: "index.html", content: '<html><body><div id="root"></div></body></html>' },
          { path: "app.js", content: 'const el = document.getElementById("app-root"); el.appendChild(node);' },
        ),
      }),
    );
    expect(d.category).toBe("missing-mount-point");
    expect(d.confidence).toBeGreaterThanOrEqual(0.85);
    expect(d.filesInvolved).toEqual(expect.arrayContaining(["app.js", "index.html"]));
    expect(d.evidence.some((e) => e.includes('id="app-root"'))).toBe(true);
  });

  it("null access where every referenced id EXISTS stays runtime-crash (no fake mount diagnosis)", () => {
    const d = classifyFailure(
      ev({
        errors: ["TypeError: Cannot read properties of null (reading 'value')"],
        files: files(
          { path: "index.html", content: '<div id="root"></div>' },
          { path: "app.js", content: 'document.getElementById("root").value;' },
        ),
      }),
    );
    expect(d.category).toBe("runtime-crash");
  });

  it("runtime crash extracts the identifier and finds the file containing it", () => {
    const d = classifyFailure(
      ev({
        errors: ["ReferenceError: renderBoard is not defined [line 44]"],
        files: files(
          { path: "game.js", content: "function drawBoard() {} renderBoard();" },
          { path: "style.css", content: "body{}" },
        ),
      }),
    );
    expect(d.category).toBe("runtime-crash");
    expect(d.filesInvolved).toContain("game.js");
    expect(d.filesNotInvolved).toContain("style.css");
  });

  it("plain SyntaxError (not '<') → syntax with the [file:line] source hint", () => {
    const d = classifyFailure(
      ev({
        errors: ["SyntaxError: missing ) after argument list [js/app.js:12]"],
        files: files({ path: "js/app.js", content: "console.log(1" }, { path: "index.html", content: "" }),
      }),
    );
    expect(d.category).toBe("syntax");
    expect(d.filesInvolved).toEqual(["js/app.js"]);
  });

  it("pure network failures → network-api, files matched by hostname", () => {
    const d = classifyFailure(
      ev({
        errors: ["Network call failed: 403 Forbidden for https://api.weather.com/v1/now"],
        files: files(
          { path: "app.js", content: 'fetch("https://api.weather.com/v1/now")' },
          { path: "index.html", content: "<html></html>" },
        ),
      }),
    );
    expect(d.category).toBe("network-api");
    expect(d.filesInvolved).toContain("app.js");
  });

  it("environment limit (no WebGL) is classified as environment-limit — never a code bug", () => {
    const d = classifyFailure(
      ev({
        errors: ["THREE.WebGLRenderer: Error creating WebGL context."],
        consoleLogs: [{ level: "warn", message: "ENVIRONMENT LIMIT (not a code bug): this browser/machine cannot create a WebGL context…" }],
        files: files({ path: "index.html", content: "" }),
      }),
    );
    expect(d.category).toBe("environment-limit");
    expect(d.filesInvolved).toEqual([]);
  });

  it("white screen with zero captured errors stays below the patch threshold", () => {
    const d = classifyFailure(ev({ whiteScreen: true, errors: ["WHITE SCREEN: the app rendered nothing — likely caused by the page rendered no content"] }));
    expect(d.category).toBe("white-screen");
    expect(d.confidence).toBeLessThan(CONFIDENCE_THRESHOLD);
  });
});

/* ------------------------------------------------------------------ */
/* Failure comparison                                                  */
/* ------------------------------------------------------------------ */

describe("failure comparison — honest before/after verdicts", () => {
  it("normalizeError strips line numbers and urls so retries compare stably", () => {
    expect(normalizeError("TypeError: x is null [app.js:12]")).toBe(normalizeError("TypeError: x is null [app.js:99]"));
    expect(normalizeError("Network call failed: 404 for https://a.com/x.js")).toBe(
      normalizeError("Network call failed: 404 for https://b.org/y.js"),
    );
  });

  it("no errors after → fixed", () => {
    expect(compareFailures(["TypeError: boom"], [])).toBe("fixed");
  });

  it("new error appeared and nothing resolved → worse", () => {
    expect(compareFailures(["TypeError: boom [a.js:1]"], ["TypeError: boom [a.js:1]", "ReferenceError: x is not defined"])).toBe("worse");
  });

  it("one error resolved, none new → improved", () => {
    expect(compareFailures(["TypeError: boom", "ReferenceError: x is not defined"], ["TypeError: boom"])).toBe("improved");
  });

  it("same failure persists → same", () => {
    expect(compareFailures(["TypeError: boom [a.js:3]"], ["TypeError: boom [a.js:7]"])).toBe("same");
  });

  it("failureSignature is order-independent and deduplicated", () => {
    expect(failureSignature(["A: x [1]", "B: y"])).toBe(failureSignature(["B: y", "A: x [2]", "A: x [3]"]));
  });
});

/* ------------------------------------------------------------------ */
/* Patch decision rules                                                */
/* ------------------------------------------------------------------ */

const highConfidence: Diagnosis = {
  category: "syntax",
  confidence: 0.85,
  summary: "s",
  evidence: ["SyntaxError"],
  filesInvolved: ["app.js"],
  filesNotInvolved: ["index.html"],
};

describe("patch decision rules", () => {
  it("patches when confidence ≥ threshold and no history blocks it", () => {
    const s = createDebugSession("p1", 5);
    const a = decideDebugAction(s, highConfidence, ["SyntaxError: bad [app.js:1]"]);
    expect(a.act).toBe("patch");
  });

  it("low confidence → ask-user, never a blind patch", () => {
    const s = createDebugSession("p1", null);
    const a = decideDebugAction(s, { ...highConfidence, confidence: 0.4 }, ["odd error"]);
    expect(a.act).toBe("ask-user");
    expect(a.reason).toContain("threshold");
  });

  it("repeated ineffective fix — same file + same diagnosis → ask-user", () => {
    let s = createDebugSession("p1", null);
    s = beginRound(s, highConfidence, ["SyntaxError: bad [app.js:1]"]);
    s = recordVerification(s, ["SyntaxError: bad [app.js:1]"]); // outcome: same
    const a = decideDebugAction(s, highConfidence, ["SyntaxError: bad [app.js:1]"]);
    expect(a.act).toBe("ask-user");
    expect(a.reason).toContain("app.js");
  });

  it("a DIFFERENT diagnosis on the same session may still patch", () => {
    let s = createDebugSession("p1", null);
    s = beginRound(s, highConfidence, ["SyntaxError: bad [app.js:1]"]);
    s = recordVerification(s, ["TypeError: other"]); // outcome: same (swap)
    const next: Diagnosis = { ...highConfidence, category: "runtime-crash", filesInvolved: ["game.js"] };
    const a = decideDebugAction(s, next, ["TypeError: other"]);
    expect(a.act).toBe("patch");
  });

  it("fix made things WORSE → rollback decision", () => {
    let s = createDebugSession("p1", 3);
    s = beginRound(s, highConfidence, ["SyntaxError: bad"]);
    s = recordVerification(s, ["SyntaxError: bad", "ReferenceError: q is not defined"]); // worse
    const a = decideDebugAction(s, highConfidence, ["SyntaxError: bad", "ReferenceError: q is not defined"]);
    expect(a.act).toBe("rollback");
    expect(a.reason).toContain("worse");
  });

  it(`hard stop after ${MAX_DEBUG_ROUNDS} rounds`, () => {
    let s = createDebugSession("p1", null);
    for (let i = 0; i < MAX_DEBUG_ROUNDS; i++) {
      const diag: Diagnosis = { ...highConfidence, category: "runtime-crash", filesInvolved: [`f${i}.js`] };
      s = beginRound(s, diag, [`Error kind ${i}`]);
      s = recordVerification(s, [`Error kind ${i + 1}`]); // same-count swap → "same"
    }
    const a = decideDebugAction(s, { ...highConfidence, filesInvolved: ["new.js"] }, ["Error kind 99"]);
    expect(a.act).toBe("stop");
  });

  it("environment limit → explain, even with rounds left", () => {
    const s = createDebugSession("p1", null);
    const diag: Diagnosis = { ...highConfidence, category: "environment-limit", confidence: 0.95, filesInvolved: [] };
    const a = decideDebugAction(s, diag, ["ENVIRONMENT LIMIT: no WebGL"]);
    expect(a.act).toBe("explain");
  });

  it("recordVerification fills the outcome exactly once", () => {
    let s = createDebugSession("p1", null);
    s = beginRound(s, highConfidence, ["A"]);
    s = recordVerification(s, []);
    expect(s.rounds[0].outcome).toBe("fixed");
    const again = recordVerification(s, ["B"]);
    expect(again.rounds[0].outcome).toBe("fixed"); // not overwritten
  });
});

/* ------------------------------------------------------------------ */
/* Prompt & report                                                     */
/* ------------------------------------------------------------------ */

describe("debug prompt & report", () => {
  it("buildDebugPrompt enforces smallest-edit scope: allowed files, forbidden files, no rewrite", () => {
    const p = buildDebugPrompt(highConfidence, "- SyntaxError [app.js:1]");
    expect(p).toContain("ONLY these");
    expect(p).toContain("app.js");
    expect(p).toContain("must NOT touch");
    expect(p).toContain("index.html");
    expect(p).toContain("SMALLEST possible edit");
    expect(p).toContain("do NOT refactor");
  });

  it("formatDebugReport shows diagnosis, confidence, evidence, decision, and verification", () => {
    const r = formatDebugReport({
      roundNumber: 2,
      diagnosis: highConfidence,
      action: { act: "patch", reason: "confidence 85% ≥ threshold, round 2/3" },
      verification: { previousRound: 1, outcome: "improved" },
    });
    expect(r).toContain("🩺 Debug Report — round 2/3");
    expect(r).toContain("syntax · confidence 85%");
    expect(r).toContain("Verification of round 1: IMPROVED");
    expect(r).toContain("Files involved: app.js");
    expect(r).toContain("Ruled out");
  });

  it("ask-user report states that nothing will be touched", () => {
    const r = formatDebugReport({
      roundNumber: 0,
      diagnosis: { ...highConfidence, confidence: 0.4 },
      action: { act: "ask-user", reason: "below threshold" },
      verification: null,
    });
    expect(r).toContain("no file will be touched");
  });

  it("session baseline checkpoint is kept for the rollback anchor", () => {
    const s: DebugSession = createDebugSession("p9", 12);
    expect(s.baselineCheckpointSeq).toBe(12);
    expect(s.rounds).toEqual([]);
  });
});
