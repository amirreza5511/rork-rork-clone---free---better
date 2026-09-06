/**
 * Multi-destination Deployment (blueprint layer 16 — Deployment Engine,
 * phone mirror of web/src/lib/deployTargets.ts).
 *
 * Adds a real choice of hosting destination — the existing companion-server
 * publish (Gap B, lib/companion.ts) plus GitHub Pages (githubPublish.ts) —
 * with a safety net: every deploy is recorded, so a later deploy that turns
 * out broken can be rolled back to the last known-good deploy automatically.
 */
import AsyncStorage from "@react-native-async-storage/async-storage";

import type { ProjectFile } from "./buildProjects";
import { publishFromPhone, type ServerConfig } from "./companion";
import { publishProjectFromPhone } from "./githubPublish";
import { loadConnections } from "./connections";
import { verifyDeployment } from "./deploymentVerification";
import { recordVerdicts } from "./verificationOps";
import { updateBuildSession } from "./buildSession";

export type DeployTarget = "github-pages" | "own-server";

export interface DeployRecord {
  id: string;
  target: DeployTarget;
  url: string;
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

export async function loadDeployHistory(projectId: string): Promise<DeployRecord[]> {
  try {
    const raw = await AsyncStorage.getItem(`${KEY_PREFIX}${projectId}`);
    return raw ? (JSON.parse(raw) as DeployRecord[]) : [];
  } catch {
    return [];
  }
}

async function saveDeployHistory(projectId: string, records: DeployRecord[]): Promise<void> {
  try {
    await AsyncStorage.setItem(`${KEY_PREFIX}${projectId}`, JSON.stringify(records.slice(-MAX_RECORDS)));
  } catch (err) {
    console.log("[deployTargets] history persist failed (deploy itself already happened)", err);
  }
}

/** Which destinations are actually usable right now, given connected services. */
export async function availableDeployTargets(companionConfigured: boolean): Promise<{ id: DeployTarget; label: string; ready: boolean }[]> {
  const conns = await loadConnections();
  return [
    { id: "own-server", label: "Your own server", ready: companionConfigured },
    { id: "github-pages", label: "GitHub Pages (free)", ready: Boolean(conns.githubToken && conns.githubUser) },
  ];
}

/**
 * Deploys to the chosen destination and records the outcome. Throws on
 * failure (callers keep their existing error handling) — the record is
 * still saved with ok:false first so the failure itself is traceable.
 */
export async function deployTo(
  projectId: string,
  target: DeployTarget,
  projectName: string,
  files: ProjectFile[],
  companionConfig?: ServerConfig,
): Promise<string> {
  let url: string;
  try {
    if (target === "own-server") {
      if (!companionConfig) throw new Error("Companion server not configured — connect it in Settings first.");
      url = await publishFromPhone(companionConfig, projectName, files);
    } else {
      const conns = await loadConnections();
      if (!conns.githubToken || !conns.githubUser) throw new Error("GitHub not connected — add a token in Settings first.");
      url = await publishProjectFromPhone(conns.githubToken, conns.githubUser, projectName, files);
    }
  } catch (err) {
    const record: DeployRecord = { id: makeId(), target, url: "", ok: false, error: (err as Error).message, createdAt: Date.now() };
    await saveDeployHistory(projectId, [...(await loadDeployHistory(projectId)), record]);
    recordVerdicts([verifyDeployment(record)]);
    throw err;
  }
  const record: DeployRecord = { id: makeId(), target, url, ok: true, createdAt: Date.now() };
  await saveDeployHistory(projectId, [...(await loadDeployHistory(projectId)), record]);
  recordVerdicts([verifyDeployment(record)]);
  // Section 17 (Canonical BuildSession) live wiring: the session's own
  // deployment fields now track the SAME real successful deploy this
  // function already recorded, so reconnect/resume code reading BuildSession
  // sees where the project is actually live without re-deriving it.
  void updateBuildSession(projectId, (s) => ({ ...s, deploymentTarget: target, deploymentUrl: url }));
  return url;
}

/** The last successful deploy to a given target, if any — the rollback anchor. */
export async function lastGoodDeploy(projectId: string, target: DeployTarget): Promise<DeployRecord | null> {
  const history = (await loadDeployHistory(projectId)).filter((r) => r.target === target && r.ok);
  return history.length > 0 ? history[history.length - 1] : null;
}

/**
 * Rolls a deployment back: re-publishes the file set captured before the
 * failed deploy to the same target. Returns the new deploy record (rollback
 * deploys are recorded like any other deploy).
 */
export async function rollbackDeploy(
  projectId: string,
  target: DeployTarget,
  projectName: string,
  goodFiles: ProjectFile[],
  companionConfig?: ServerConfig,
): Promise<string> {
  return deployTo(projectId, target, projectName, goodFiles, companionConfig);
}
