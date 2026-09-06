/**
 * Evidence-First Smart Self-Debugger v1 (Phase 4).
 *
 * Replaces "guess and rewrite" fixing with a deterministic pipeline:
 *   capture evidence → classify the failure → diagnosis with a confidence
 *   score + files involved / explicitly NOT involved → patch decision.
 *
 * Patch rules (all pinned by selfDebug.test.ts):
 *  - no patch below the confidence threshold — the user is asked instead
 *  - smallest possible edit, never a full-file rewrite when avoidable
 *  - never the same file twice with the same diagnosis
 *  - new failure is compared against the previous one after every fix
 *  - hard stop after MAX_DEBUG_ROUNDS rounds
 *  - auto-rollback to the last stable checkpoint when a fix made things WORSE
 *  - environment limits (e.g. no WebGL in this browser) are explained, never "fixed"
 *
 * Pure engine — all UI/workspace behavior (running builds, rolling back,
 * posting the Debug Report card) lives at the call sites in Workspace.tsx.
 */

import type { ProjectFile } from "@/lib/types";

/* ------------- */
/* Evidence      */
/* ------------- */

export interface DebugConsoleLine {
  level: "log" | "info" | "warn" | "error";
  message: string;
}

/** Everything the debugger is allowed to reason from — real captures only, never guesses. */
export interface DebugEvidence {
  /** Runtime errors reported by the preview iframe (exact messages, may include [file:line] and stack). */
  errors: string[];
  /** Recent console output from the preview (log/info/warn/error). */
  consoleLogs: DebugConsoleLine[];
  /** True when the white-screen detector fired. */
  whiteScreen: boolean;
  /** Current project files (used to verify hypotheses, e.g. a missing mount id). */
  files: ProjectFile[];
}

/* ------------- */
/* Classification */
/* ------------- */

export type FailureCategory =
  | "html-instead-of-script"
  | "syntax"
  | "module-resolution"
  | "missing-mount-point"
  | "runtime-crash"
  | "network-api"
  | "service-worker"
  | "environment-limit"
  | "white-screen"
  | "unknown";

export interface Diagnosis {
  category: FailureCategory;
  /** 0..1 — how sure the classifier is, based on hard evidence. */
  confidence: number;
  /** One-sentence human explanation of WHAT broke and WHY. */
  summary: string;
  /** The exact evidence lines this diagnosis is based on. */
  evidence: string[];
  /** Files that must be looked at / edited. */
  filesInvolved: string[];
  /** Files explicitly ruled out — the patch must NOT touch them. */
  filesNotInvolved: string[];
}

/** Below this confidence the debugger never patches — it hands off to the user. */
export const CONFIDENCE_THRESHOLD = 0.55;
/** Hard stop: never more than this many automatic debug rounds per session. */
export const MAX_DEBUG_ROUNDS = 3;

const htmlFilesOf = (files: ProjectFile[]): string[] =>
  files.filter((f) => f.path.endsWith(".html")).map((f) => f.path);
const jsFilesOf = (files: ProjectFile[]): string[] =>
  files.filter((f) => /\.(js|mjs|jsx|ts|tsx)$/.test(f.path)).map((f) => f.path);

/** Extracts "[file.js:12]" / "[line 12]" source hints from an error string. */
function extractFileHint(error: string, files: ProjectFile[]): string | null {
  const m = error.match(/\[([\w./-]+\.(?:js|mjs|css|html)):\d+\]/i);
  if (m) {
    const base = m[1].split("/").pop() ?? m[1];
    const hit = files.find((f) => f.path === m[1] || (f.path.split("/").pop() ?? "") === base);
    if (hit) return hit.path;
  }
  return null;
}

/** Files whose content mentions a given needle (identifier, import path, URL…). */
function filesMentioning(files: ProjectFile[], needle: string): string[] {
  if (!needle || needle.length < 2) return [];
  return files.filter((f) => f.content.includes(needle)).map((f) => f.path);
}

/** All mount ids a JS file references via getElementById / querySelector('#…'). */
function referencedMountIds(files: ProjectFile[]): { id: string; file: string }[] {
  const out: { id: string; file: string }[] = [];
  const re = /getElementById\(\s*["']([\w-]+)["']\s*\)|querySelector\(\s*["']#([\w-]+)["']\s*\)/g;
  for (const f of files) {
    if (!/\.(js|mjs)$/.test(f.path)) continue;
    let m: RegExpExecArray | null;
    while ((m = re.exec(f.content)) !== null) {
      const id = m[1] ?? m[2];
      if (id) out.push({ id, file: f.path });
    }
  }
  return out;
}

/** True when some HTML file declares this element id. */
function idExistsInHtml(files: ProjectFile[], id: string): boolean {
  const re = new RegExp(`id=["']${id}["']`);
  return files.some((f) => f.path.endsWith(".html") && re.test(f.content));
}

function withRuledOut(files: ProjectFile[], involved: string[]): { filesInvolved: string[]; filesNotInvolved: string[] } {
  const inv = [...new Set(involved)];
  const not = inv.length > 0 ? files.map((f) => f.path).filter((p) => !inv.includes(p)) : [];
  return { filesInvolved: inv, filesNotInvolved: not };
}

/**
 * Deterministic, evidence-first failure classification. Rules are checked in
 * priority order; every returned diagnosis cites the exact evidence lines.
 */
export function classifyFailure(ev: DebugEvidence): Diagnosis {
  const allText = [...ev.errors, ...ev.consoleLogs.map((l) => l.message)];

  // 0. Environment limit — honestly NOT a code bug; never patched.
  const envLine = allText.find((t) => t.includes("ENVIRONMENT LIMIT"));
  if (envLine) {
    return {
      category: "environment-limit",
      confidence: 0.95,
      summary: "This is an environment limitation of the current browser/machine — not a bug in the generated code. Patching would break working code.",
      evidence: [envLine],
      filesInvolved: [],
      filesNotInvolved: ev.files.map((f) => f.path),
    };
  }

  // 1. "Unexpected token '<'" — a script URL returned HTML (404/error page).
  const tokenLt = ev.errors.find((e) => /unexpected token\s*'?<'?/i.test(e));
  if (tokenLt) {
    const failedJs = allText.find((t) => /network call failed.*\.js/i.test(t));
    const urlMatch = failedJs?.match(/https?:\/\/\S+|[\w./-]+\.js/);
    const involved = [
      ...htmlFilesOf(ev.files),
      ...(urlMatch ? filesMentioning(ev.files, urlMatch[0].split("/").pop() ?? "") : []),
    ];
    return {
      category: "html-instead-of-script",
      confidence: 0.9,
      summary:
        "A <script> received HTML instead of JavaScript — a script URL is wrong or returns a 404/error page (the '<' is the start of that HTML). The fix is the script reference, not the app logic.",
      evidence: [tokenLt, ...(failedJs ? [failedJs] : [])],
      ...withRuledOut(ev.files, involved),
    };
  }

  // 2. Module resolution — bad import path / specifier / missing export.
  const moduleErr = ev.errors.find((e) =>
    /failed to resolve module|cannot find module|error resolving module specifier|does not provide an export|failed to fetch dynamically imported module/i.test(e),
  );
  if (moduleErr) {
    const spec = moduleErr.match(/["']([^"']+)["']/)?.[1] ?? "";
    const involved = [...filesMentioning(ev.files, spec), ...(spec ? [] : jsFilesOf(ev.files))];
    return {
      category: "module-resolution",
      confidence: 0.85,
      summary: `An import cannot be resolved${spec ? ` ("${spec}")` : ""} — the path/specifier is wrong or the target file does not exist. Fix the import (or add the missing file), nothing else.`,
      evidence: [moduleErr],
      ...withRuledOut(ev.files, involved),
    };
  }

  // 3. Syntax error (other than the '<' case handled above).
  const syntaxErr = ev.errors.find((e) => /syntaxerror/i.test(e));
  if (syntaxErr) {
    const hint = extractFileHint(syntaxErr, ev.files);
    return {
      category: "syntax",
      confidence: 0.85,
      summary: `The JavaScript parser rejected the code${hint ? ` in ${hint}` : ""} — a genuine syntax error at the reported line. Fix that exact spot.`,
      evidence: [syntaxErr],
      ...withRuledOut(ev.files, hint ? [hint] : jsFilesOf(ev.files).slice(0, 2)),
    };
  }

  // 4. Missing mount point — null DOM access AND the referenced id is provably absent.
  const nullErr = ev.errors.find((e) =>
    /cannot read propert(?:y|ies) of null|null is not an object|cannot set propert(?:y|ies) of null/i.test(e),
  );
  if (nullErr) {
    for (const ref of referencedMountIds(ev.files)) {
      if (!idExistsInHtml(ev.files, ref.id)) {
        const involved = [ref.file, ...htmlFilesOf(ev.files)];
        return {
          category: "missing-mount-point",
          confidence: 0.9,
          summary: `The script in ${ref.file} looks up the element id "${ref.id}", but NO html file declares id="${ref.id}" — the DOM lookup returns null. Add the element or fix the id; the logic itself is fine.`,
          evidence: [nullErr, `verified: id="${ref.id}" is referenced in ${ref.file} but missing from every .html file`],
          ...withRuledOut(ev.files, involved),
        };
      }
    }
    // Null access but every referenced id exists → generic runtime crash (lower confidence).
  }

  // 5. Service worker.
  const swErr = ev.errors.find((e) => /service ?worker|sw\.js/i.test(e));
  if (swErr) {
    return {
      category: "service-worker",
      confidence: 0.7,
      summary: "A service-worker registration/script failed — sandboxed previews cannot register service workers; the registration must be guarded or removed.",
      evidence: [swErr],
      ...withRuledOut(ev.files, filesMentioning(ev.files, "serviceWorker")),
    };
  }

  // 6. Failed network/API call.
  const netErr = ev.errors.find((e) => /network call failed/i.test(e));
  if (netErr && ev.errors.every((e) => /network call failed/i.test(e))) {
    const url = netErr.match(/https?:\/\/\S+/)?.[0] ?? "";
    const involved = url ? filesMentioning(ev.files, new URL(url).hostname) : jsFilesOf(ev.files);
    return {
      category: "network-api",
      confidence: 0.75,
      summary: `An external API call failed${url ? ` (${url.slice(0, 100)})` : ""} — wrong URL, CORS, or the service rejected the request. Fix the request or add honest error handling; the rest of the app is fine.`,
      evidence: [netErr],
      ...withRuledOut(ev.files, involved),
    };
  }

  // 7. Runtime crash — TypeError/ReferenceError/RangeError with usable identifiers.
  const crash = ev.errors.find((e) => /typeerror|referenceerror|rangeerror/i.test(e));
  if (crash || nullErr) {
    const err = crash ?? nullErr ?? "";
    const ident =
      err.match(/([\w$]+) is not defined/)?.[1] ??
      err.match(/reading ['‘"]([\w$]+)['’"]/)?.[1] ??
      err.match(/([\w$.]+) is not a function/)?.[1]?.split(".").pop() ??
      "";
    const hint = extractFileHint(err, ev.files);
    const involved = hint ? [hint] : filesMentioning(ev.files, ident).filter((p) => /\.(js|mjs|html)$/.test(p));
    return {
      category: "runtime-crash",
      confidence: involved.length > 0 ? 0.7 : 0.5,
      summary: `The app crashed at runtime${ident ? ` around "${ident}"` : ""}${hint ? ` in ${hint}` : ""} — fix the crashing statement and the state it depends on, nothing else.`,
      evidence: [err],
      ...withRuledOut(ev.files, involved),
    };
  }

  // 8. White screen with no captured error — too little evidence to patch safely.
  if (ev.whiteScreen || ev.errors.some((e) => e.startsWith("WHITE SCREEN"))) {
    return {
      category: "white-screen",
      confidence: 0.4,
      summary: "The preview rendered nothing but no runtime error was captured — the evidence is too thin to name a cause. A human look (or more logs) is needed before touching any file.",
      evidence: ev.errors.length > 0 ? ev.errors.slice(0, 3) : ["white-screen detector fired with zero captured errors"],
      filesInvolved: [],
      filesNotInvolved: [],
    };
  }

  return {
    category: "unknown",
    confidence: 0.3,
    summary: "The captured evidence does not match any known failure pattern — patching blindly would be a guess.",
    evidence: ev.errors.slice(0, 3),
    filesInvolved: [],
    filesNotInvolved: [],
  };
}

/* ---------------------- */
/* Failure comparison     */
/* ---------------------- */

/** Normalizes an error for before/after comparison (strips line numbers, urls, counts). */
export function normalizeError(error: string): string {
  return error
    .toLowerCase()
    .replace(/\[[^\]]*\]/g, "")
    .replace(/https?:\/\/\S+/g, "<url>")
    .replace(/\d+/g, "#")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 120);
}

/** Stable signature of a whole failure state — used to detect "same failure as before". */
export function failureSignature(errors: string[]): string {
  return [...new Set(errors.map(normalizeError))].sort().join(" || ");
}

export type FailureComparison = "fixed" | "improved" | "same" | "worse";

/**
 * Honest before/after verdict:
 *  - fixed: no errors remain
 *  - worse: new errors appeared and nothing was resolved, or the total grew
 *  - improved: some old errors resolved, no new ones
 *  - same: everything else (e.g. one swapped for another)
 */
export function compareFailures(before: string[], after: string[]): FailureComparison {
  const b = new Set(before.map(normalizeError));
  const a = new Set(after.map(normalizeError));
  if (a.size === 0) return "fixed";
  const fresh = [...a].filter((x) => !b.has(x));
  const resolved = [...b].filter((x) => !a.has(x));
  if (fresh.length > 0 && resolved.length === 0) return "worse";
  if (a.size > b.size) return "worse";
  if (resolved.length > 0 && fresh.length === 0) return "improved";
  return "same";
}

/* ---------------------- */
/* Debug session & rules  */
/* ---------------------- */

export interface DebugRound {
  round: number;
  category: FailureCategory;
  signature: string;
  targetFiles: string[];
  errorsBefore: string[];
  /** Filled in by recordVerification on the NEXT observation. */
  outcome?: FailureComparison;
}

export interface DebugSession {
  projectId: string;
  startedAt: number;
  /** Checkpoint seq at session start — the rollback anchor when no stable checkpoint exists. */
  baselineCheckpointSeq: number | null;
  rounds: DebugRound[];
}

export function createDebugSession(projectId: string, baselineCheckpointSeq: number | null): DebugSession {
  return { projectId, startedAt: Date.now(), baselineCheckpointSeq, rounds: [] };
}

/**
 * Verification step: the errors observed NOW are the "after" of the last
 * patched round. Records the honest outcome on that round.
 */
export function recordVerification(session: DebugSession, currentErrors: string[]): DebugSession {
  const last = session.rounds[session.rounds.length - 1];
  if (!last || last.outcome !== undefined) return session;
  const outcome = compareFailures(last.errorsBefore, currentErrors);
  return {
    ...session,
    rounds: session.rounds.map((r, i) => (i === session.rounds.length - 1 ? { ...r, outcome } : r)),
  };
}

/** Appends a new (pending-verification) round after a patch decision. */
export function beginRound(session: DebugSession, diagnosis: Diagnosis, errorsBefore: string[]): DebugSession {
  return {
    ...session,
    rounds: [
      ...session.rounds,
      {
        round: session.rounds.length + 1,
        category: diagnosis.category,
        signature: failureSignature(errorsBefore),
        targetFiles: diagnosis.filesInvolved,
        errorsBefore,
      },
    ],
  };
}

export type DebugAction =
  | { act: "patch"; reason: string }
  | { act: "ask-user"; reason: string }
  | { act: "rollback"; reason: string }
  | { act: "stop"; reason: string }
  | { act: "explain"; reason: string };

/** Live-tunable limits (Phase 6 Brain Config). Defaults match the pinned constants. */
export interface DebugLimits {
  confidenceThreshold: number;
  maxRounds: number;
}

/**
 * THE patch-decision rules (pinned by tests). Assumes recordVerification was
 * already applied for the current errors. `limits` lets the promoted Brain
 * Config tune the gate — omitted, behavior is exactly the shipped constants.
 */
export function decideDebugAction(
  session: DebugSession,
  diagnosis: Diagnosis,
  currentErrors: string[],
  limits: DebugLimits = { confidenceThreshold: CONFIDENCE_THRESHOLD, maxRounds: MAX_DEBUG_ROUNDS },
): DebugAction {
  // Environment limits are explained, never patched — regardless of rounds.
  if (diagnosis.category === "environment-limit") {
    return { act: "explain", reason: "environment limitation — not a code bug; patching would damage working code" };
  }
  // A previous fix made things WORSE → restore, don't dig deeper.
  const last = session.rounds[session.rounds.length - 1];
  if (last?.outcome === "worse") {
    return {
      act: "rollback",
      reason: `fix round ${last.round} made things worse (new errors appeared) — auto-restoring the last good checkpoint instead of patching on top of damage`,
    };
  }
  // Hard stop after the configured number of automatic rounds.
  if (session.rounds.length >= limits.maxRounds) {
    return {
      act: "stop",
      reason: `hard stop — ${limits.maxRounds} automatic debug rounds are the limit; a human decision is needed now`,
    };
  }
  // Below the confidence threshold the debugger never touches files.
  if (diagnosis.confidence < limits.confidenceThreshold) {
    return {
      act: "ask-user",
      reason: `confidence ${(diagnosis.confidence * 100).toFixed(0)}% is below the ${(limits.confidenceThreshold * 100).toFixed(0)}% patch threshold — patching would be a guess`,
    };
  }
  // Never the same file(s) twice with the same diagnosis — that's the definition of an ineffective fix.
  const currentSig = failureSignature(currentErrors);
  const repeat = session.rounds.find(
    (r) =>
      r.category === diagnosis.category &&
      (r.signature === currentSig || r.targetFiles.some((f) => diagnosis.filesInvolved.includes(f))),
  );
  if (repeat) {
    return {
      act: "ask-user",
      reason: `round ${repeat.round} already patched ${repeat.targetFiles.join(", ") || "these files"} for the same "${diagnosis.category}" diagnosis and the failure persists — repeating the same fix would be dishonest`,
    };
  }
  return { act: "patch", reason: `confidence ${(diagnosis.confidence * 100).toFixed(0)}% ≥ threshold, round ${session.rounds.length + 1}/${limits.maxRounds}` };
}

/* ---------------------- */
/* Prompt & report        */
/* ---------------------- */

/**
 * Smallest-edit patch prompt: names the diagnosis, the exact evidence, the
 * files allowed to change and the files that must NOT be touched.
 */
export function buildDebugPrompt(diagnosis: Diagnosis, annotatedErrors: string): string {
  const scope =
    diagnosis.filesInvolved.length > 0
      ? `Files you may edit (ONLY these): ${diagnosis.filesInvolved.join(", ")}.\nFiles you must NOT touch (ruled out by the evidence): ${
          diagnosis.filesNotInvolved.slice(0, 10).join(", ") || "none"
        }.`
      : "Identify the single file that needs the fix from the evidence — edit only that one.";
  return [
    `AUTOMATIC DEBUG — diagnosis: ${diagnosis.category} (confidence ${(diagnosis.confidence * 100).toFixed(0)}%).`,
    diagnosis.summary,
    "",
    "Evidence (real captures, not guesses):",
    ...diagnosis.evidence.map((e) => `- ${e}`),
    "",
    "Errors with code context:",
    annotatedErrors,
    "",
    scope,
    "Make the SMALLEST possible edit — change only the lines needed to fix this diagnosis. Do NOT rewrite files, do NOT refactor, do NOT add features.",
    "Output only the file(s) that must change, as complete file blocks.",
  ].join("\n");
}

/** The Debug Report card posted into chat before/instead of a patch round. */
export function formatDebugReport(input: {
  roundNumber: number;
  diagnosis: Diagnosis;
  action: DebugAction;
  verification?: { previousRound: number; outcome: FailureComparison } | null;
}): string {
  const { roundNumber, diagnosis, action, verification } = input;
  const actionLabel: Record<DebugAction["act"], string> = {
    patch: `🔧 Patch round ${roundNumber}/${MAX_DEBUG_ROUNDS} — smallest possible edit, only the files named above`,
    "ask-user": "🙋 Handing off to you — no file will be touched",
    rollback: "⏪ Auto-rollback to the last good checkpoint",
    stop: "🛑 Hard stop — no more automatic rounds",
    explain: "ℹ️ Explanation only — this is not a code bug, nothing will be patched",
  };
  const lines = [
    `🩺 Debug Report — round ${roundNumber}/${MAX_DEBUG_ROUNDS}`,
    `• Diagnosis: ${diagnosis.category} · confidence ${(diagnosis.confidence * 100).toFixed(0)}%`,
    `• ${diagnosis.summary}`,
    `• Evidence:`,
    ...diagnosis.evidence.slice(0, 4).map((e) => `   - ${e.slice(0, 220)}`),
    diagnosis.filesInvolved.length > 0 ? `• Files involved: ${diagnosis.filesInvolved.join(", ")}` : "• Files involved: not identifiable from the evidence",
    diagnosis.filesNotInvolved.length > 0 ? `• Ruled out (will not be touched): ${diagnosis.filesNotInvolved.slice(0, 8).join(", ")}` : null,
    verification ? `• Verification of round ${verification.previousRound}: ${verification.outcome.toUpperCase()}` : null,
    `• Decision: ${actionLabel[action.act]}`,
    `• Why: ${action.reason}`,
  ].filter((l): l is string => l !== null);
  return lines.join("\n");
}
