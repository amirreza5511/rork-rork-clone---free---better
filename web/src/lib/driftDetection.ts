/**
 * AUN2 Project Brain phase (web mirror) — Section 14: Architecture Drift
 * Detection. See expo/lib/driftDetection.ts for the full header — logic is
 * byte-identical aside from the ProjectIndex import path.
 */
import type { ProjectIndex } from "@/lib/projectIndex";
import { classifyFileRole, type ArchitectureRole } from "@/lib/architectureModel";

export interface DriftFinding {
  path: string;
  role: ArchitectureRole;
  expectedLocation: string;
  reason: string;
}

function topSegment(path: string): string {
  const parts = path.split("/").filter(Boolean);
  return parts.length > 1 ? parts[0] : "(root)";
}

export function detectArchitectureDrift(index: ProjectIndex): DriftFinding[] {
  const entries = Object.values(index.files);
  const byRole = new Map<ArchitectureRole, string[]>();
  for (const entry of entries) {
    const role = classifyFileRole(entry.path, entry);
    (byRole.get(role) ?? byRole.set(role, []).get(role)!).push(entry.path);
  }

  const findings: DriftFinding[] = [];
  for (const [role, paths] of byRole) {
    if (paths.length < 3) continue;
    const segmentCounts = new Map<string, number>();
    for (const p of paths) {
      const seg = topSegment(p);
      segmentCounts.set(seg, (segmentCounts.get(seg) ?? 0) + 1);
    }
    const [majoritySeg, majorityCount] = Array.from(segmentCounts.entries()).sort((a, b) => b[1] - a[1])[0];
    if (majorityCount / paths.length < 0.6) continue;
    for (const p of paths) {
      if (topSegment(p) !== majoritySeg) {
        findings.push({
          path: p,
          role,
          expectedLocation: majoritySeg,
          reason: `${majorityCount} of ${paths.length} files classified as this role live under "${majoritySeg}/", but this one doesn't — possible drift from the established convention.`,
        });
      }
    }
  }
  return findings.slice(0, 20);
}

export function formatDriftFindings(findings: DriftFinding[]): string {
  if (findings.length === 0) return "";
  return findings.map((f) => `- ${f.path} (${f.role}): ${f.reason}`).join("\n");
}
