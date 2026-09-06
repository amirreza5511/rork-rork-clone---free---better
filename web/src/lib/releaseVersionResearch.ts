/**
 * AUN2 Phase 4 (Autonomous Research Engine), Sections 14-15 — Release Notes
 * Analysis, Version Compatibility Analysis. See expo/lib for the full
 * header — logic is byte-identical aside from the ExternalDependency import.
 */
import type { ExternalDependency } from "@/lib/dependencyIntelligence";

export interface ReleaseNoteEntry {
  version: string;
  notes: string[];
}

const VERSION_HEADER_RE = /^#{1,4}\s*v?(\d+\.\d+(?:\.\d+)?)\b.*$/gm;
const BULLET_RE = /^[-*]\s+(.+)$/gm;

export function parseReleaseNotes(text: string): ReleaseNoteEntry[] {
  const headerMatches = [...text.matchAll(VERSION_HEADER_RE)];
  if (headerMatches.length === 0) return [];
  const entries: ReleaseNoteEntry[] = [];
  for (let i = 0; i < headerMatches.length; i++) {
    const start = headerMatches[i].index ?? 0;
    const end = i + 1 < headerMatches.length ? (headerMatches[i + 1].index ?? text.length) : text.length;
    const section = text.slice(start, end);
    const versionMatch = /v?(\d+\.\d+(?:\.\d+)?)/.exec(headerMatches[i][0]);
    const notes = [...section.matchAll(BULLET_RE)].map((b) => b[1].trim()).slice(0, 15);
    if (versionMatch) entries.push({ version: versionMatch[1], notes });
  }
  return entries;
}

export function formatReleaseNotes(entries: ReleaseNoteEntry[]): string {
  if (entries.length === 0) return "";
  const latest = entries[0];
  return `Release notes found for v${latest.version}${latest.notes.length > 0 ? `: ${latest.notes.slice(0, 3).join("; ")}` : ""}`;
}

export interface VersionCompatibilityFinding {
  packageName: string;
  requiredRange: string;
  declaredVersion: string;
  looksCompatible: boolean;
}

const REQUIREMENT_RE = /\b([\w.-]+)\s*(?:requires|needs)\s*(?:version\s*)?([\^~>=<]*[\d.]+(?:\s*-\s*[\d.]+)?)/gi;

export function checkVersionCompatibility(text: string, declared: ExternalDependency[]): VersionCompatibilityFinding[] {
  const findings: VersionCompatibilityFinding[] = [];
  let m: RegExpExecArray | null;
  const re = new RegExp(REQUIREMENT_RE);
  while ((m = re.exec(text))) {
    const name = m[1];
    const dep = declared.find((d) => d.name.toLowerCase() === name.toLowerCase());
    if (!dep) continue;
    const requiredRange = m[2];
    const declaredDigits = dep.version.replace(/[^\d.]/g, "");
    const requiredDigits = requiredRange.replace(/[^\d.]/g, "");
    const looksCompatible = declaredDigits.split(".")[0] === requiredDigits.split(".")[0];
    findings.push({ packageName: name, requiredRange, declaredVersion: dep.version, looksCompatible });
    if (findings.length >= 10) break;
  }
  return findings;
}

export function formatVersionCompatibility(findings: VersionCompatibilityFinding[]): string {
  if (findings.length === 0) return "";
  return `Version compatibility: ${findings
    .map((f) => `${f.packageName} declared ${f.declaredVersion} vs. required ${f.requiredRange} — ${f.looksCompatible ? "likely compatible" : "possible mismatch, verify manually"}`)
    .join("; ")}`;
}
