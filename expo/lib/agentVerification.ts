/**
 * Phase 5 Section 26 — Agent Verification. Every agent's own output is
 * checked against its declared objective/expectedOutput/verification before
 * the orchestrator accepts it — not just the ownership/scope guard
 * (recordGeneration) that already existed. A failing check causes the
 * orchestrator to REJECT the output (fail the task, which unblocks a retry
 * through the existing retryTask machinery) rather than silently merge it.
 */
import type { AgentTask, TaskRole } from "@/lib/agentTasks";
import type { ProjectFile } from "@/lib/buildProjects";

export interface VerificationResult {
  passed: boolean;
  reasons: string[];
}

/** Pulls real, meaningful keywords out of a stated verification/expectedOutput string (drops stopwords/short tokens). */
function meaningfulKeywords(text: string): string[] {
  const stop = new Set(["the", "and", "for", "that", "with", "this", "should", "does", "have", "when", "into", "from", "your", "works", "check"]);
  return [...new Set(text.toLowerCase().match(/[a-z0-9_]{4,}/g) ?? [])].filter((w) => !stop.has(w)).slice(0, 8);
}

/**
 * Role-specific structural checks over what the agent actually produced —
 * bounded, real, checkable signals (not a claim of full semantic understanding).
 */
function roleSpecificIssues(role: TaskRole, changeSet: ProjectFile[]): string[] {
  const issues: string[] = [];
  const combined = changeSet.map((f) => f.content).join("\n");
  if (role === "security" && changeSet.length > 0) {
    if (/\beval\s*\(/.test(combined) || /new Function\s*\(/.test(combined)) {
      issues.push("security agent's own output contains eval()/new Function() — flagged, not accepted");
    }
  }
  if (role === "documentation" && changeSet.length > 0) {
    const hasProse = changeSet.some((f) => f.path.endsWith(".md") || /\/\*\*[\s\S]*?\*\//.test(f.content) || /^\s*\/\//m.test(f.content));
    if (!hasProse) issues.push("documentation agent produced no markdown or comment content");
  }
  return issues;
}

/**
 * Verifies one task's generated change set against what it actually promised
 * to deliver. Real, bounded static checks — never a claim of true semantic
 * understanding of "does this button really work."
 */
export function verifyAgentOutput(
  task: Pick<AgentTask, "role" | "objective" | "expectedOutput" | "verification">,
  changeSet: ProjectFile[],
  rejectedFiles?: string[],
): VerificationResult {
  const reasons: string[] = [];
  if (changeSet.length === 0) reasons.push("no in-scope files were produced");
  if (rejectedFiles && rejectedFiles.length > 0) {
    reasons.push(`out-of-scope files were rejected: ${rejectedFiles.join(", ")}`);
  }
  const combined = changeSet.map((f) => f.content).join("\n").toLowerCase();
  const keywords = meaningfulKeywords(`${task.verification} ${task.expectedOutput}`);
  if (changeSet.length > 0 && keywords.length > 0) {
    const missing = keywords.filter((k) => !combined.includes(k));
    if (missing.length === keywords.length) {
      reasons.push(`none of the stated verification/expected-output terms (${keywords.join(", ")}) appear anywhere in the produced content`);
    }
  }
  reasons.push(...roleSpecificIssues(task.role, changeSet));
  return { passed: reasons.length === 0, reasons };
}
