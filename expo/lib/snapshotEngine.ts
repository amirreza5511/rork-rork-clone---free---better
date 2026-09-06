/**
 * AUN2 Project Brain phase (mobile) — Section 21: Project Snapshot Engine.
 *
 * A point-in-time capture of the brain's FULL derived understanding (index +
 * architecture + health), distinct from web/mobile's `checkpoints.ts`
 * (Phase 1 Section 16), which snapshots raw FILE CONTENTS for revert, not
 * the brain's derived model. Stored under its own AsyncStorage key so it
 * never collides with or is confused for a file-content checkpoint.
 */
import AsyncStorage from "@react-native-async-storage/async-storage";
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

export async function loadBrainSnapshots(projectId: string): Promise<BrainSnapshot[]> {
  try {
    const raw = await AsyncStorage.getItem(KEY_PREFIX + projectId);
    return raw ? (JSON.parse(raw) as BrainSnapshot[]) : [];
  } catch {
    return [];
  }
}

/** Appends a new snapshot, capped at MAX_SNAPSHOTS (oldest dropped first). */
export async function saveBrainSnapshot(snapshot: BrainSnapshot): Promise<void> {
  try {
    const existing = await loadBrainSnapshots(snapshot.projectId);
    const next = [...existing, snapshot].slice(-MAX_SNAPSHOTS);
    await AsyncStorage.setItem(KEY_PREFIX + snapshot.projectId, JSON.stringify(next));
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

/** Section 21 — compares two snapshots of the same project to show real drift over time. */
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
