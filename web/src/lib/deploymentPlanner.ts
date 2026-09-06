/**
 * Phase 8, Sections 1/3/4 — Deployment Runtime, Deployment Planner,
 * Multi-Platform Deployment.
 *
 * Reuses (never duplicates) the already-real `deployTargets.ts` (which
 * targets, ready/not-ready), `deploymentVerification.ts` (Phase 7, deploy
 * outcome verdicts), and `verificationOps.ts`'s `recordVerdicts` (metrics).
 * This module is the thin planning layer that decides WHICH target(s) are
 * viable and what order/checks to run before `deployTo` is actually called
 * — it does not re-implement deployment itself.
 */
import type { DeployTarget } from "./deployTargets";

export interface DeploymentPlanStep {
  target: DeployTarget;
  ready: boolean;
  reason: string;
}

export interface DeploymentPlan {
  steps: DeploymentPlanStep[];
  recommended: DeployTarget | null;
  blockers: string[];
}

/**
 * Section 3/4 — given the real available-target readiness list (from
 * `availableDeployTargets`) and whether the project actually has files to
 * ship, produce a real plan: which target to try first, and any real
 * blocker preventing deployment altogether (no files, no target ready).
 */
export function planDeployment(
  targets: { id: DeployTarget; label: string; ready: boolean }[],
  fileCount: number,
): DeploymentPlan {
  const blockers: string[] = [];
  if (fileCount === 0) blockers.push("Project has no files to deploy.");
  const readyTargets = targets.filter((t) => t.ready);
  if (readyTargets.length === 0) blockers.push("No deploy target is configured/ready yet — connect GitHub or a companion server in Settings.");

  const steps: DeploymentPlanStep[] = targets.map((t) => ({
    target: t.id,
    ready: t.ready,
    reason: t.ready ? `${t.label} is connected and ready.` : `${t.label} is not yet connected.`,
  }));

  // Prefer github-pages when both are ready (free, no extra server dependency).
  const recommended = readyTargets.find((t) => t.id === "github-pages")?.id ?? readyTargets[0]?.id ?? null;

  return { steps, recommended, blockers };
}

export function formatDeploymentPlan(plan: DeploymentPlan): string {
  if (plan.blockers.length > 0) return `Deployment blocked: ${plan.blockers.join(" ")}`;
  if (!plan.recommended) return "";
  return `Deployment plan: recommend deploying to ${plan.recommended} first.`;
}
