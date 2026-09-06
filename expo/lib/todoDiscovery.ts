/**
 * Phase 8, Section 28 — TODO Discovery.
 *
 * Real, bounded scan of the project's own source text for TODO/FIXME/HACK
 * markers — no invented findings, only what's literally present in a file.
 */
import type { ProjectFile } from "./buildProjects";

export interface TodoFinding {
  path: string;
  line: number;
  kind: "TODO" | "FIXME" | "HACK";
  text: string;
}

const MARKER_RE = /\b(TODO|FIXME|HACK)\b[:\s]*(.*)/;

export function discoverTodos(files: ProjectFile[]): TodoFinding[] {
  const findings: TodoFinding[] = [];
  for (const f of files) {
    const lines = f.content.split("\n");
    for (let i = 0; i < lines.length; i++) {
      const m = MARKER_RE.exec(lines[i]);
      if (m) {
        findings.push({ path: f.path, line: i + 1, kind: m[1] as TodoFinding["kind"], text: m[2].trim().slice(0, 140) });
      }
    }
  }
  return findings.slice(0, 100);
}

export function formatTodoFindings(findings: TodoFinding[]): string {
  if (findings.length === 0) return "";
  const lines = [`Outstanding TODOs/FIXMEs/HACKs found (${findings.length}):`];
  for (const f of findings.slice(0, 15)) lines.push(`- ${f.path}:${f.line} [${f.kind}] ${f.text || "(no detail)"}`);
  return lines.join("\n");
}
