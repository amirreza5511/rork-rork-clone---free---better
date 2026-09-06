/**
 * AUN2 Project Brain phase (web mirror) — Section 21: Project Snapshot
 * Engine. See expo/lib/snapshotEngine.ts for the full header. Uses
 * localStorage instead of AsyncStorage — the platform-appropriate durable
 * store — with identical shape/logic otherwise.
 */
import type { ProjectIndex } from "@/lib/projectIndex";
import type { ArchitectureModel } from "@/lib/architectureModel";
import type { ProjectHealthReport } from "@/lib/projectHealth";

export interface BrainSnapshot {
  projectId: string;
  takenAt: number;
  fileCount: number;
  healthScore: number;
  roleCounts: Partial<Record<string, number>>;
  duplicateCount: number;
  deadCodeCount: number;
}

const KEY_PREFIX = "aun.brain.snapshot.v1.";
const MAX_SNAPSHOTS = 20;

export function buildBrainSnapshot(index: ProjectIndex, architecture: ArchitectureModel, health: ProjectHealthReport): BrainSnapshot {
  const roleCounts: Partial<Record<string, number>> = {};
  for (const [role, paths] of Object.entries(architecture.roles)) roleCounts[role] = paths.length;
  return {
    projectId: index.projectId,
    takenAt: Date.now(),
    fileCount: Object.keys(index.files).length,
    healthScore: health.score,
    roleCounts,
    duplicateCount: health.duplicates.length,
    deadCodeCount: health.deadCode.length,
  };
}

export function loadBrainSnapshots(projectId: string): BrainSnapshot[] {
  try {
    const raw = localStorage.getItem(KEY_PREFIX + projectId);
    return raw ? (JSON.parse(raw) as BrainSnapshot[]) : [];
  } catch {
    return [];
  }
}

export function saveBrainSnapshot(snapshot: BrainSnapshot): void {
  try {
    const existing = loadBrainSnapshots(snapshot.projectId);
    const next = [...existing, snapshot].slice(-MAX_SNAPSHOTS);
    localStorage.setItem(KEY_PREFIX + snapshot.projectId, JSON.stringify(next));
  } catch {
    // snapshot history only — safe to skip on storage failure
  }
}

export interface SnapshotDiff {
  fileCountDelta: number;
  healthScoreDelta: number;
  duplicateCountDelta: number;
  deadCodeCountDelta: number;
  summary: string;
}

export function diffBrainSnapshots(before: BrainSnapshot, after: BrainSnapshot): SnapshotDiff {
  const fileCountDelta = after.fileCount - before.fileCount;
  const healthScoreDelta = after.healthScore - before.healthScore;
  const duplicateCountDelta = after.duplicateCount - before.duplicateCount;
  const deadCodeCountDelta = after.deadCodeCount - before.deadCodeCount;
  const bits: string[] = [];
  if (fileCountDelta !== 0) bits.push(`${fileCountDelta > 0 ? "+" : ""}${fileCountDelta} files`);
  if (healthScoreDelta !== 0) bits.push(`health ${healthScoreDelta > 0 ? "+" : ""}${healthScoreDelta}`);
  if (duplicateCountDelta !== 0) bits.push(`${duplicateCountDelta > 0 ? "+" : ""}${duplicateCountDelta} duplicate finding(s)`);
  if (deadCodeCountDelta !== 0) bits.push(`${deadCodeCountDelta > 0 ? "+" : ""}${deadCodeCountDelta} dead-code finding(s)`);
  return { fileCountDelta, healthScoreDelta, duplicateCountDelta, deadCodeCountDelta, summary: bits.length > 0 ? bits.join(", ") : "no measurable change" };
}
