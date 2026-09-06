/**
 * Phase 7, Sections 21/22 — Deployment Verification, Production Monitoring.
 * Web mirror of expo/lib/deploymentVerification.ts — identical logic, same
 * honest bounded scope (reactive deploy-history-derived signal, not live
 * uptime polling).
 */
import type { DeployRecord } from "@/lib/deployTargets";
import type { DomainVerdict, DomainStatus } from "@/lib/verificationDomains";

export function verifyDeployment(record: DeployRecord): DomainVerdict {
  const evidence: string[] = [];
  let status: DomainStatus = "passed";

  if (!record.ok) {
    status = "failed";
    evidence.push(record.error ?? "deploy reported failure with no error detail");
  } else if (!record.url || record.url.trim().length === 0) {
    status = "failed";
    evidence.push("deploy reported success but returned no URL — cannot confirm it is live");
  } else {
    evidence.push(`deployed to ${record.target}: ${record.url}`);
  }

  return {
    domain: "deployment" as DomainVerdict["domain"],
    status,
    confidence: status === "passed" ? 0.6 : 0.7,
    evidence,
    source: "deploymentVerification.verifyDeployment",
    recovery: status === "failed" ? ["retry the deploy", "check the target's connection/credentials in Settings", "roll back to the last known-good deploy via rollbackDeploy"] : [],
  };
}

export interface ProductionMonitoringSummary {
  target: string;
  totalDeploys: number;
  failedDeploys: number;
  failureRate: number;
  lastDeployOk: boolean | null;
  note: string;
}

export function summarizeProductionHealth(history: DeployRecord[], target: string): ProductionMonitoringSummary {
  const forTarget = history.filter((r) => r.target === target);
  const failed = forTarget.filter((r) => !r.ok).length;
  const last = forTarget.length > 0 ? forTarget[forTarget.length - 1] : null;
  return {
    target,
    totalDeploys: forTarget.length,
    failedDeploys: failed,
    failureRate: forTarget.length > 0 ? failed / forTarget.length : 0,
    lastDeployOk: last ? last.ok : null,
    note: forTarget.length === 0
      ? "no deploys recorded yet for this target"
      : last && !last.ok
        ? "most recent deploy to this target failed — consider rolling back"
        : "most recent recorded deploy succeeded (based on deploy history, not live uptime polling)",
  };
}

export function formatProductionHealth(summary: ProductionMonitoringSummary): string {
  return `Production health (${summary.target}): ${summary.totalDeploys} deploy(s), ${summary.failedDeploys} failed (${Math.round(summary.failureRate * 100)}%). ${summary.note}`;
}
