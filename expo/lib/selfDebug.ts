/**
 * Phase 18 — Evidence-First Smart Self-Debugger, phone mirror of web's
 * selfDebug.ts (Phase 4/17). Same deterministic pipeline: capture real
 * evidence → classify → confidence-gated patch decision → compare before/after
 * → hard stop / auto-rollback. Kept algorithmically identical to web wherever
 * the phone's evidence allows (this is the FIRST time the phone has any
 * evidence at all — see the WebView bridge in app/build/[id].tsx).
 */
import type { ProjectFile } from "@/lib/buildProjects";

export interface DebugConsoleLine {
  level: "log" | "info" | "warn" | "error";
  message: string;
}

/** Everything the debugger is allowed to reason from — real captures only, never guesses. */
export interface DebugEvidence {
  errors: string[];
  consoleLogs: DebugConsoleLine[];
  whiteScreen: boolean;
  files: ProjectFile[];
}

export type FailureCategory =
  | "html-instead-of-script"
  | "syntax"
  | "runtime-crash"
  | "network-api"
  | "missing-mount-point"
  | "environment-limit"
  | "white-screen"
  | "unknown";

export interface Diagnosis {
  category: FailureCategory;
  confidence: number;
  summary: string;
  evidence: string[];
  filesInvolved: string[];
  filesNotInvolved: string[];
}

export const CONFIDENCE_THRESHOLD = 0.55;
export const MAX_DEBUG_ROUNDS = 3;

const jsFilesOf = (files: ProjectFile[]): string[] => files.filter((f) => f.path.endsWith(".js")).map((f) => f.path);
const htmlFilesOf = (files: ProjectFile[]): string[] => files.filter((f) => f.path.endsWith(".html")).map((f) => f.path);

function filesMentioning(files: ProjectFile[], needle: string): string[] {
  if (!needle || needle.length < 2) return [];
  return files.filter((f) => f.content.includes(needle)).map((f) => f.path);
}

function withRuledOut(files: ProjectFile[], involved: string[]): { filesInvolved: string[]; filesNotInvolved: string[] } {
  const inv = [...new Set(involved)];
  const not = inv.length > 0 ? files.map((f) => f.path).filter((p) => !inv.includes(p)) : [];
  return { filesInvolved: inv, filesNotInvolved: not };
}

/** Deterministic, evidence-first classification — same priority order as web. */
export function classifyFailure(ev: DebugEvidence): Diagnosis {
  const allText = [...ev.errors, ...ev.consoleLogs.map((l) => l.message)];

  const envLine = allText.find((t) => t.includes("ENVIRONMENT LIMIT"));
  if (envLine) {
    return {
      category: "environment-limit",
      confidence: 0.95,
      summary: "This is a limitation of the phone preview environment, not a bug in the generated code.",
      evidence: [envLine],
      filesInvolved: [],
      filesNotInvolved: ev.files.map((f) => f.path),
    };
  }

  const tokenLt = ev.errors.find((e) => /unexpected token\s*'?<'?/i.test(e));
  if (tokenLt) {
    return {
      category: "html-instead-of-script",
      confidence: 0.85,
      summary: "A script reference is broken — the JS bundle received HTML instead of JavaScript.",
      evidence: [tokenLt],
      ...withRuledOut(ev.files, htmlFilesOf(ev.files)),
    };
  }

  const syntaxErr = ev.errors.find((e) => /syntaxerror/i.test(e));
  if (syntaxErr) {
    return {
      category: "syntax",
      confidence: 0.85,
      summary: "The JavaScript parser rejected the code — a genuine syntax error.",
      evidence: [syntaxErr],
      ...withRuledOut(ev.files, jsFilesOf(ev.files)),
    };
  }

  const nullErr = ev.errors.find((e) => /cannot read propert(?:y|ies) of null|null is not an object/i.test(e));
  if (nullErr) {
    return {
      category: "missing-mount-point",
      confidence: 0.7,
      summary: "The script tried to use a DOM element that doesn't exist — likely a missing id in the HTML.",
      evidence: [nullErr],
      ...withRuledOut(ev.files, [...htmlFilesOf(ev.files), ...jsFilesOf(ev.files)]),
    };
  }

  const netErr = ev.errors.find((e) => /network|fetch|failed to load/i.test(e));
  if (netErr) {
    return {
      category: "network-api",
      confidence: 0.65,
      summary: "A network/API call failed in the preview.",
      evidence: [netErr],
      ...withRuledOut(ev.files, jsFilesOf(ev.files)),
    };
  }

  const crash = ev.errors.find((e) => /typeerror|referenceerror|rangeerror/i.test(e));
  if (crash) {
    const ident = crash.match(/([\w$]+) is not defined/)?.[1] ?? crash.match(/([\w$.]+) is not a function/)?.[1] ?? "";
    const involved = ident ? filesMentioning(ev.files, ident).filter((p) => /\.(js|html)$/.test(p)) : [];
    return {
      category: "runtime-crash",
      confidence: involved.length > 0 ? 0.7 : 0.5,
      summary: `The app crashed at runtime${ident ? ` around "${ident}"` : ""} — fix the crashing statement, nothing else.`,
      evidence: [crash],
      ...withRuledOut(ev.files, involved),
    };
  }

  if (ev.whiteScreen) {
    return {
      category: "white-screen",
      confidence: 0.4,
      summary: "The preview rendered nothing and no runtime error was captured — too little evidence to patch safely.",
      evidence: ev.errors.length > 0 ? ev.errors.slice(0, 3) : ["white-screen with zero captured errors"],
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

export function failureSignature(errors: string[]): string {
  return [...new Set(errors.map(normalizeError))].sort().join(" || ");
}

export type FailureComparison = "fixed" | "improved" | "same" | "worse";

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

export interface DebugRound {
  round: number;
  category: FailureCategory;
  signature: string;
  targetFiles: string[];
  errorsBefore: string[];
  outcome?: FailureComparison;
}

export interface DebugSession {
  projectId: string;
  startedAt: number;
  rounds: DebugRound[];
}

export function createDebugSession(projectId: string): DebugSession {
  return { projectId, startedAt: Date.now(), rounds: [] };
}

export function recordVerification(session: DebugSession, currentErrors: string[]): DebugSession {
  const last = session.rounds[session.rounds.length - 1];
  if (!last || last.outcome !== undefined) return session;
  const outcome = compareFailures(last.errorsBefore, currentErrors);
  return { ...session, rounds: session.rounds.map((r, i) => (i === session.rounds.length - 1 ? { ...r, outcome } : r)) };
}

export function beginRound(session: DebugSession, diagnosis: Diagnosis, errorsBefore: string[]): DebugSession {
  return {
    ...session,
    rounds: [
      ...session.rounds,
      { round: session.rounds.length + 1, category: diagnosis.category, signature: failureSignature(errorsBefore), targetFiles: diagnosis.filesInvolved, errorsBefore },
    ],
  };
}

export type DebugAction =
  | { act: "patch"; reason: string }
  | { act: "ask-user"; reason: string }
  | { act: "stop"; reason: string }
  | { act: "explain"; reason: string };

export function decideDebugAction(session: DebugSession, diagnosis: Diagnosis, currentErrors: string[]): DebugAction {
  if (diagnosis.category === "environment-limit") {
    return { act: "explain", reason: "environment limitation — not a code bug; patching would damage working code" };
  }
  if (session.rounds.length >= MAX_DEBUG_ROUNDS) {
    return { act: "stop", reason: `hard stop — ${MAX_DEBUG_ROUNDS} automatic debug rounds are the limit` };
  }
  if (diagnosis.confidence < CONFIDENCE_THRESHOLD) {
    return { act: "ask-user", reason: `confidence ${(diagnosis.confidence * 100).toFixed(0)}% is below the ${(CONFIDENCE_THRESHOLD * 100).toFixed(0)}% patch threshold` };
  }
  const currentSig = failureSignature(currentErrors);
  const repeat = session.rounds.find(
    (r) => r.category === diagnosis.category && (r.signature === currentSig || r.targetFiles.some((f) => diagnosis.filesInvolved.includes(f))),
  );
  if (repeat) {
    return { act: "ask-user", reason: `round ${repeat.round} already patched the same "${diagnosis.category}" diagnosis and it persists` };
  }
  return { act: "patch", reason: `confidence ${(diagnosis.confidence * 100).toFixed(0)}% ≥ threshold, round ${session.rounds.length + 1}/${MAX_DEBUG_ROUNDS}` };
}

export function buildDebugPrompt(diagnosis: Diagnosis, errors: string[]): string {
  const scope =
    diagnosis.filesInvolved.length > 0
      ? `Files you may edit (ONLY these): ${diagnosis.filesInvolved.join(", ")}.`
      : "Identify the single file that needs the fix from the evidence — edit only that one.";
  return [
    `AUTOMATIC DEBUG — diagnosis: ${diagnosis.category} (confidence ${(diagnosis.confidence * 100).toFixed(0)}%).`,
    diagnosis.summary,
    "",
    "Evidence (real captures from the phone preview, not guesses):",
    ...diagnosis.evidence.map((e) => `- ${e}`),
    "",
    "Errors:",
    ...errors.slice(0, 5).map((e) => `- ${e}`),
    "",
    scope,
    "Make the SMALLEST possible edit. Prefer a ```patch: hunk over rewriting a whole file. Do NOT refactor, do NOT add features.",
  ].join("\n");
}

export function formatDebugReport(input: { roundNumber: number; diagnosis: Diagnosis; action: DebugAction }): string {
  const { roundNumber, diagnosis, action } = input;
  const actionLabel: Record<DebugAction["act"], string> = {
    patch: `🔧 Patch round ${roundNumber}/${MAX_DEBUG_ROUNDS} — smallest possible edit`,
    "ask-user": "🙋 Handing off to you — no file will be touched",
    stop: "🛑 Hard stop — no more automatic rounds",
    explain: "ℹ️ Explanation only — not a code bug",
  };
  const lines = [
    `🩺 Debug Report — round ${roundNumber}/${MAX_DEBUG_ROUNDS}`,
    `• Diagnosis: ${diagnosis.category} · confidence ${(diagnosis.confidence * 100).toFixed(0)}%`,
    `• ${diagnosis.summary}`,
    diagnosis.filesInvolved.length > 0 ? `• Files involved: ${diagnosis.filesInvolved.join(", ")}` : "• Files involved: not identifiable from the evidence",
    `• Decision: ${actionLabel[action.act]}`,
    `• Why: ${action.reason}`,
  ];
  return lines.join("\n");
}
