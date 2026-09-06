/**
 * AUN2 Phase 4 (Autonomous Research Engine), Sections 10-11 — Stack Trace
 * Research, Error Investigation. See expo/lib for the full header — logic
 * is byte-identical.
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
