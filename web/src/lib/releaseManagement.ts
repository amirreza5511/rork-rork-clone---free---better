/**
 * Phase 8, Section 17 — Release Management.
 *
 * Reuses the real DeployRecord history (deployTargets.ts) rather than
 * inventing a second store — a "release" here is simply the real set of
 * deploys that happened together in one project session, grouped by a
 * caller-supplied time window (default 10 minutes), since no separate
 * release-tagging mechanism exists elsewhere in the project.
 */
import type { DeployRecord } from "@/lib/deployTargets";

export interface Release {
  id: string;
  deploys: DeployRecord[];
  startedAt: number;
  endedAt: number;
  allSucceeded: boolean;
}

/** Groups real deploy history into releases — deploys within `windowMs` of each other are one release. */
export function groupIntoReleases(history: DeployRecord[], windowMs = 10 * 60 * 1000): Release[] {
  if (history.length === 0) return [];
  const sorted = [...history].sort((a, b) => a.createdAt - b.createdAt);
  const releases: Release[] = [];
  let current: DeployRecord[] = [sorted[0]];

  for (let i = 1; i < sorted.length; i++) {
    const prev = current[current.length - 1];
    if (sorted[i].createdAt - prev.createdAt <= windowMs) {
      current.push(sorted[i]);
    } else {
      releases.push(toRelease(current));
      current = [sorted[i]];
    }
  }
  releases.push(toRelease(current));
  return releases;
}

function toRelease(deploys: DeployRecord[]): Release {
  return {
    id: `rel_${deploys[0].id}`,
    deploys,
    startedAt: deploys[0].createdAt,
    endedAt: deploys[deploys.length - 1].createdAt,
    allSucceeded: deploys.every((d) => d.ok),
  };
}

export function formatRelease(release: Release): string {
  const targets = Array.from(new Set(release.deploys.map((d) => d.target))).join(", ");
  return `Release ${release.id}: ${release.deploys.length} deploy(s) to ${targets}, ${release.allSucceeded ? "all succeeded" : "one or more failed"}.`;
}
