/**
 * Multi-destination Deployment (blueprint layer 16 — Deployment Engine).
 *
 * Adds a real choice of hosting destination on top of the existing publish
 * paths (GitHub Pages via services/github.ts, self-hosted companion server
 * via lib/server.ts) plus a safety net: every deploy is recorded with the
 * checkpoint it deployed from, so a later deploy that turns out broken can
 * be rolled back to the last known-good deployed checkpoint automatically.
 */

import type { ProjectFile } from "@/lib/types";
import { publishToServer, serverConfigured } from "@/lib/server";
import { publishProject } from "@/services/github";
import { loadConnections } from "@/lib/connections";
import { verifyDeployment } from "@/lib/deploymentVerification";
import { recordVerdicts } from "@/lib/verificationOps";
import { updateBuildSession } from "@/lib/buildSession";

export type DeployTarget = "github-pages" | "own-server";

export interface DeployRecord {
  id: string;
  target: DeployTarget;
  url: string;
  /** Checkpoint seq this deploy was built from, if known — the rollback anchor. */
  checkpointSeq: number | null;
  ok: boolean;
  error?: string;
  createdAt: number;
}

const KEY_PREFIX = "aun.deploys.v1.";
const MAX_RECORDS = 50;

let idCounter = 0;
function makeId(): string {
  idCounter += 1;
  return `dep_${Date.now().toString(36)}_${idCounter.toString(36)}${Math.random().toString(36).slice(2, 5)}`;
}

export function loadDeployHistory(projectId: string): DeployRecord[] {
  try {
    const raw = localStorage.getItem(`${KEY_PREFIX}${projectId}`);
    return raw ? (JSON.parse(raw) as DeployRecord[]) : [];
  } catch {
    return [];
  }
}

function saveDeployHistory(projectId: string, records: DeployRecord[]): void {
  try {
    localStorage.setItem(`${KEY_PREFIX}${projectId}`, JSON.stringify(records.slice(-MAX_RECORDS)));
  } catch {
    // storage full — history degrades gracefully, deploy itself already happened
  }
}

/** Which destinations are actually usable right now, given connected services. */
export function availableDeployTargets(): { id: DeployTarget; label: string; ready: boolean }[] {
  const conns = loadConnections();
  return [
    { id: "github-pages", label: "GitHub Pages (free)", ready: Boolean(conns.githubToken && conns.githubUser) },
    { id: "own-server", label: "Your own server", ready: serverConfigured() },
  ];
}

/**
 * Deploys to the chosen destination and records the outcome tied to the
 * checkpoint it was built from. Throws on failure (same as the underlying
 * publish call) so callers keep their existing error handling — the record
 * is still saved with ok:false first so the failure itself is traceable.
 */
export async function deployTo(
  projectId: string,
  target: DeployTarget,
  projectName: string,
  files: ProjectFile[],
  checkpointSeq: number | null,
): Promise<string> {
  let url: string;
  try {
    if (target === "own-server") {
      url = await publishToServer(projectName, files);
    } else {
      const conns = loadConnections();
      if (!conns.githubToken || !conns.githubUser) throw new Error("GitHub not connected — connect it in Settings first.");
      url = await publishProject(conns.githubToken, conns.githubUser, projectName, files);
    }
  } catch (err) {
    const record: DeployRecord = {
      id: makeId(),
      target,
      url: "",
      checkpointSeq,
      ok: false,
      error: (err as Error).message,
      createdAt: Date.now(),
    };
    saveDeployHistory(projectId, [...loadDeployHistory(projectId), record]);
    recordVerdicts([verifyDeployment(record)]);
    throw err;
  }
  const record: DeployRecord = { id: makeId(), target, url, checkpointSeq, ok: true, createdAt: Date.now() };
  saveDeployHistory(projectId, [...loadDeployHistory(projectId), record]);
  recordVerdicts([verifyDeployment(record)]);
  // Section 17 (Canonical BuildSession) live wiring: mirrors expo's identical wiring.
  void updateBuildSession(projectId, (s) => ({ ...s, deploymentTarget: target, deploymentUrl: url }));
  return url;
}

/** The last successful deploy to a given target, if any — the rollback anchor. */
export function lastGoodDeploy(projectId: string, target: DeployTarget): DeployRecord | null {
  const history = loadDeployHistory(projectId).filter((r) => r.target === target && r.ok);
  return history.length > 0 ? history[history.length - 1] : null;
}

/**
 * Rolls a deployment back: re-publishes the file set captured at the last
 * known-good deployed checkpoint to the same target. Returns the new deploy
 * record (rollback deploys are recorded like any other deploy, distinguishable
 * by checkpointSeq matching the earlier good deploy's).
 */
export async function rollbackDeploy(
  projectId: string,
  target: DeployTarget,
  projectName: string,
  goodFiles: ProjectFile[],
  goodCheckpointSeq: number | null,
): Promise<string> {
  return deployTo(projectId, target, projectName, goodFiles, goodCheckpointSeq);
}
