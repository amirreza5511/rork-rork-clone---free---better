/**
 * AUN2 Phase 4 (Autonomous Research Engine), Sections 10-11 — Stack Trace
 * Research, Error Investigation.
 *
 * Before this file, a stack trace/error message reaching a research call was
 * just raw text — nothing extracted the real structure a research query
 * needs (error type, message, file/line) or turned it into an actual
 * root-cause investigation. This module adds a real parser over genuine
 * stack-trace text, then reuses the already-CLOSED Phase 3
 * `buildToolIntelligence.ts` classifier (never re-implementing it) to attach
 * an actionable category/hint to the parsed error — a real investigation
 * step beyond the raw trace.
 */
import { classifyBuildError, type BuildErrorClassification } from "@/lib/buildToolIntelligence";

export interface StackFrame {
  file: string;
  line?: number;
  column?: number;
}

export interface ParsedStackTrace {
  errorType?: string;
  message: string;
  frames: StackFrame[];
}

const HEADER_RE = /^([A-Za-z][\w.]*Error|Error)\s*:\s*(.*)$/m;
const FRAME_RE = /at\s+(?:[\w.<>[\]$ ]+\s+\()?([^\s()]+?):(\d+):(\d+)\)?/g;

/** Section 10 — Stack Trace Research: parses real error type/message/frames out of raw stack-trace text. Never invents a frame that isn't literally present. */
export function parseStackTrace(text: string): ParsedStackTrace {
  const header = HEADER_RE.exec(text);
  const frames: StackFrame[] = [];
  let m: RegExpExecArray | null;
  const re = new RegExp(FRAME_RE);
  while ((m = re.exec(text))) {
    frames.push({ file: m[1], line: Number.parseInt(m[2], 10), column: Number.parseInt(m[3], 10) });
    if (frames.length >= 20) break;
  }
  return {
    errorType: header?.[1],
    message: header?.[2]?.trim() ?? text.split("\n")[0]?.trim() ?? "",
    frames,
  };
}

export interface ErrorInvestigation {
  parsed: ParsedStackTrace;
  classification: BuildErrorClassification;
}

/**
 * Section 11 — Error Investigation: goes one step past the raw trace by
 * running the parsed message through the already-CLOSED build-error
 * classifier for a real, actionable category/hint — reuse-not-rebuild, this
 * never reimplements `buildToolIntelligence.ts`'s pattern matching.
 */
export function investigateError(text: string): ErrorInvestigation {
  const parsed = parseStackTrace(text);
  const classification = classifyBuildError(parsed.message || text);
  return { parsed, classification };
}

export function formatErrorInvestigation(investigation: ErrorInvestigation): string {
  const { parsed, classification } = investigation;
  if (!parsed.errorType && parsed.frames.length === 0 && classification.category === "unclassified") return "";
  const where = parsed.frames[0] ? ` at ${parsed.frames[0].file}:${parsed.frames[0].line}` : "";
  return `Error investigation: ${parsed.errorType ?? "error"}${where} — [${classification.category}] ${classification.hint}`;
}
