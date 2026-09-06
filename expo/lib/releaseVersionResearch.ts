/**
 * AUN2 Phase 4 (Autonomous Research Engine), Sections 14-15 — Release Notes
 * Analysis, Version Compatibility Analysis.
 *
 * Before this file, `researchPlanner.ts` only flagged "release notes" /
 * "changelog" wording as a trigger to research at all — nothing actually
 * parsed real release-note content once fetched, and nothing compared a
 * requirement mentioned in research output against what the project itself
 * already declares (reusing the already-CLOSED Project Brain
 * `dependencyIntelligence.ts` model, never re-parsing package.json here).
 */
import type { ExternalDependency } from "@/lib/dependencyIntelligence";

export interface ReleaseNoteEntry {
  version: string;
  notes: string[];
}

const VERSION_HEADER_RE = /^#{1,4}\s*v?(\d+\.\d+(?:\.\d+)?)\b.*$/gm;
const BULLET_RE = /^[-*]\s+(.+)$/gm;

/**
 * Section 14 — Release Notes Analysis: splits real changelog-shaped text
 * into version-headed sections with their real bullet entries. Returns an
 * empty array (honest) if no version header is actually present.
 */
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
  /** Honest: a plain string range check, not real semver range resolution. */
  looksCompatible: boolean;
}

const REQUIREMENT_RE = /\b([\w.-]+)\s*(?:requires|needs)\s*(?:version\s*)?([\^~>=<]*[\d.]+(?:\s*-\s*[\d.]+)?)/gi;

/**
 * Section 15 — Version Compatibility Analysis: for a package the project
 * actually declares (from the already-CLOSED `dependencyIntelligence.ts`
 * model), checks a real "requires X version Y" mention found in fresh
 * research text against the project's own declared version — a real,
 * bounded string-shape comparison, honestly NOT full semver range solving.
 */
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
