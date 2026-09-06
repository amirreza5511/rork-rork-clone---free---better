/**
 * AUN2 Project Brain phase (web mirror) — Section 29: Project Consistency
 * Verification. See expo/lib/consistencyVerification.ts for the full
 * header — logic is byte-identical aside from import paths.
 */
import type { ProjectFile } from "@/lib/types";
import type { ProjectIndex } from "@/lib/projectIndex";

function hashContent(content: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < content.length; i++) {
    h ^= content.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(36);
}

export interface ConsistencyReport {
  staleFiles: string[];
  missingFromIndex: string[];
  deletedButIndexed: string[];
  isConsistent: boolean;
}

export function verifyIndexConsistency(index: ProjectIndex, files: ProjectFile[]): ConsistencyReport {
  const currentPaths = new Set(files.map((f) => f.path));
  const indexedPaths = new Set(Object.keys(index.files));

  const staleFiles: string[] = [];
  for (const file of files) {
    const entry = index.files[file.path];
    if (entry && entry.hash !== hashContent(file.content)) staleFiles.push(file.path);
  }

  const missingFromIndex = files.filter((f) => !indexedPaths.has(f.path)).map((f) => f.path);
  const deletedButIndexed = Array.from(indexedPaths).filter((p) => !currentPaths.has(p));

  return {
    staleFiles,
    missingFromIndex,
    deletedButIndexed,
    isConsistent: staleFiles.length === 0 && missingFromIndex.length === 0 && deletedButIndexed.length === 0,
  };
}

export function formatConsistencyReport(report: ConsistencyReport): string {
  if (report.isConsistent) return "";
  const lines: string[] = ["Project understanding may be stale:"];
  if (report.staleFiles.length > 0) lines.push(`- ${report.staleFiles.length} file(s) changed since last indexed: ${report.staleFiles.slice(0, 5).join(", ")}`);
  if (report.missingFromIndex.length > 0) lines.push(`- ${report.missingFromIndex.length} file(s) not yet indexed: ${report.missingFromIndex.slice(0, 5).join(", ")}`);
  if (report.deletedButIndexed.length > 0) lines.push(`- ${report.deletedButIndexed.length} indexed file(s) no longer exist: ${report.deletedButIndexed.slice(0, 5).join(", ")}`);
  return lines.join("\n");
}
