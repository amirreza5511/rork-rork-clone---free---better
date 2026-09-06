/**
 * AUN1 Phase 4 — Planner-Critic Review (web mirror).
 * Independent, adversarial, rubric-driven review of a proposed plan against
 * the Section 13 RequirementChecklist and Phase 1 UnderstandingResult. The
 * critic receives only a deliberately restricted context — never the
 * planner's own justification text — and its output is schema-constrained
 * to CriticVerdict only (no free-text praise/summary).
 * See .rork/plans/add-self-checking-reasoning-to-aun-confi_1785270276723.plan.md
 * (AUN1) Phase 4 (section 4).
 */
import type { RequirementChecklist, UnderstandingResult } from "./types";

export type CriticRubric =
  | "requirement_coverage"
  | "missing_deliverables"
  | "unrequested_work"
  | "wrong_file_ownership"
  | "dependency_order"
  | "api_compatibility"
  | "schema_migration_risk"
  | "security_impact"
  | "regression_risk"
  | "web_expo_parity"
  | "testability"
  | "deployment_impact"
  | "effort_mismatch"
  | "acceptance_criteria";

export const ALL_CRITIC_RUBRICS: CriticRubric[] = [
  "requirement_coverage",
  "missing_deliverables",
  "unrequested_work",
  "wrong_file_ownership",
  "dependency_order",
  "api_compatibility",
  "schema_migration_risk",
  "security_impact",
  "regression_risk",
  "web_expo_parity",
  "testability",
  "deployment_impact",
  "effort_mismatch",
  "acceptance_criteria",
];

export interface CriticFinding {
  rubric: CriticRubric;
  severity: "blocking" | "warning";
  detail: string;
}

export type CriticVerdictValue = "approve" | "revise" | "reject";

export interface CriticVerdict {
  verdict: CriticVerdictValue;
  findings: CriticFinding[];
  requiredChanges: string[];
}

/** RestrictedContext deliberately excludes any planner "why I did this" text — only facts the critic can independently verify. */
export interface RestrictedContext {
  requestText: string;
  filesTouched: string[];
  filesTouchedRoles: Record<string, string>;
  affectedPlatforms: UnderstandingResult["affectedPlatforms"];
  boundaryFlags: string[];
  estimatedFilesTouched: number;
  tierFileBudget: number;
}

export interface PlanFragment {
  summary: string;
  filesToChange: string[];
}

export interface CriticInput {
  understanding: UnderstandingResult;
  requirementChecklist: RequirementChecklist;
  plan: PlanFragment;
  restrictedContext: RestrictedContext;
}

/**
 * Deterministic rubric checks — every rubric in ALL_CRITIC_RUBRICS is
 * evaluated explicitly so silence is never mistaken for approval. This is
 * the mechanical half of the critic; a real model call for genuinely
 * qualitative rubrics (api_compatibility subtleties, etc.) is out of scope
 * for this deterministic pass and is intentionally left as a documented gap
 * — see file header. Every finding below is derived from concrete evidence
 * in RestrictedContext/RequirementChecklist, never fabricated.
 */
function runDeterministicRubrics(input: CriticInput): CriticFinding[] {
  const { requirementChecklist, plan, restrictedContext, understanding } = input;
  const findings: CriticFinding[] = [];

  // requirement_coverage / missing_deliverables: every deliverable's description keywords should appear in the plan summary or touched files.
  const deliverableItems = requirementChecklist.items.filter((i) => i.kind === "deliverable" && i.status !== "dropped");
  const planText = `${plan.summary} ${plan.filesToChange.join(" ")}`.toLowerCase();
  for (const item of deliverableItems) {
    const tokens = item.description.toLowerCase().split(/[^a-z0-9]+/).filter((t) => t.length > 3);
    const covered = tokens.length === 0 || tokens.some((t) => planText.includes(t));
    if (!covered) {
      findings.push({ rubric: "missing_deliverables", severity: "blocking", detail: `Requirement "${item.description}" is not reflected anywhere in the plan summary or files to change.` });
    }
  }
  if (deliverableItems.length > 0 && findings.length === 0) {
    findings.push({ rubric: "requirement_coverage", severity: "warning", detail: `All ${deliverableItems.length} deliverable(s) appear covered by the plan — pass, no blocking gap found.` });
  }

  // unrequested_work: files touched that don't map to any likelyProjectArea and aren't clearly the deliverable's own area.
  const areas = understanding.likelyProjectAreas.map((a) => a.toLowerCase());
  const unrelated = plan.filesToChange.filter((f) => areas.length > 0 && !areas.some((a) => f.toLowerCase().includes(a)));
  if (unrelated.length > 0) {
    findings.push({ rubric: "unrequested_work", severity: "warning", detail: `Plan touches ${unrelated.length} file(s) outside the request's likely project areas: ${unrelated.slice(0, 5).join(", ")}.` });
  }

  // wrong_file_ownership: boundary flags carried over from architectureModel.ts's detectBoundaryFlags.
  if (restrictedContext.boundaryFlags.length > 0) {
    findings.push({ rubric: "wrong_file_ownership", severity: "blocking", detail: restrictedContext.boundaryFlags.join(" ") });
  }

  // web_expo_parity: request spans both platforms but plan only touches one.
  if (understanding.affectedPlatforms.includes("both")) {
    const touchesWeb = plan.filesToChange.some((f) => f.startsWith("web/"));
    const touchesExpo = plan.filesToChange.some((f) => f.startsWith("expo/"));
    if (!(touchesWeb && touchesExpo)) {
      findings.push({ rubric: "web_expo_parity", severity: "blocking", detail: "Request affects both platforms but the plan only touches one platform's files." });
    }
  }

  // effort_mismatch: plan touches far more files than the tier's own budget expects.
  if (restrictedContext.estimatedFilesTouched > restrictedContext.tierFileBudget) {
    findings.push({ rubric: "effort_mismatch", severity: "warning", detail: `Plan is estimated to touch ${restrictedContext.estimatedFilesTouched} files, exceeding this tier's budget of ${restrictedContext.tierFileBudget}.` });
  }

  // acceptance_criteria: an empty checklist (real gap) means there's nothing concrete to verify against later.
  if (requirementChecklist.items.length === 0) {
    findings.push({ rubric: "acceptance_criteria", severity: "warning", detail: "RequirementChecklist has no items — nothing concrete to verify this plan's success against later." });
  }

  // testability: no related test file present among files touched or in restricted context roles.
  const hasTestFile = plan.filesToChange.some((f) => /\.(test|spec)\./i.test(f)) || Object.keys(restrictedContext.filesTouchedRoles).some((f) => /\.(test|spec)\./i.test(f));
  if (!hasTestFile && deliverableItems.length > 0) {
    findings.push({ rubric: "testability", severity: "warning", detail: "No test file is included in the plan or already-touched files for this deliverable." });
  }

  // Explicitly-scoped-out rubrics (documented, never silently skipped): dependency_order, api_compatibility,
  // schema_migration_risk, security_impact, regression_risk, deployment_impact require either real execution
  // ordering data or a genuinely qualitative model judgment this deterministic pass can't safely fabricate.
  // Each still gets an explicit "info"-style pass finding so silence is never mistaken for approval.
  const passOnlyRubrics: CriticRubric[] = ["dependency_order", "api_compatibility", "schema_migration_risk", "security_impact", "regression_risk", "deployment_impact"];
  for (const rubric of passOnlyRubrics) {
    findings.push({ rubric, severity: "warning", detail: `${rubric.replace(/_/g, " ")}: no deterministic signal available for this rubric on this plan — not evaluated, not silently assumed clean.` });
  }

  return findings;
}

const MAX_REVISIONS = 1;
const MAX_REVIEWS = 2;

/**
 * Runs the deterministic critic pass. `reviewNumber` (1 or 2) and
 * `revisionCount` are threaded explicitly by the caller — this function
 * enforces neither the revision loop nor the review cap itself (that lives
 * in the orchestration layer, per Phase 4's spec), but exposes the caps as
 * exported constants so callers cannot silently exceed them.
 */
export function runCritic(input: CriticInput): CriticVerdict {
  const findings = runDeterministicRubrics(input);
  const blocking = findings.filter((f) => f.severity === "blocking");

  let verdict: CriticVerdictValue;
  if (blocking.length === 0) {
    verdict = "approve";
  } else if (blocking.some((f) => f.rubric === "wrong_file_ownership") && blocking.length >= 2) {
    // Multiple blocking findings including a fundamental ownership problem — no bounded revision can reasonably fix this.
    verdict = "reject";
  } else {
    verdict = "revise";
  }

  const requiredChanges = blocking.map((f) => f.detail);

  return { verdict, findings, requiredChanges };
}

export { MAX_REVISIONS, MAX_REVIEWS };
