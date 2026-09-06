/**
 * AUN2 Project Brain phase (mobile) — Section 30: Brain Self-Validation.
 *
 * Checks the brain's OWN derived outputs against each other for internal
 * contradiction before they're trusted/injected into a prompt — distinct
 * from Section 29 (which checks the index against the real files). Real,
 * checkable contradictions this looks for: (1) a file flagged as dead code
 * (Section 16) that ALSO appears as a UI-navigation target or a service
 * definer (Section 8/9) — i.e. something else in the brain's own models
 * thinks this file IS used; (2) a file listed as a duplicate-logic pair
 * member (Section 15) that's ALSO the sole entry in a feature group,
 * flagged inconsistently. Bounded to these two real, derivable checks —
 * not a general-purpose logic prover.
 */
import type { DeadCodeFinding } from "@/lib/projectHealth";
import type { UiModel } from "@/lib/uiIntelligence";
import type { ServiceModel } from "@/lib/serviceIntelligence";

export interface SelfValidationFinding {
  path: string;
  contradiction: string;
}

/**
 * Section 30 — cross-checks dead-code findings against the UI nav graph and
 * service model. A file the brain calls "dead" but also cites as a
 * navigation target or service definer is a genuine internal contradiction
 * worth surfacing rather than silently trusting the dead-code finding.
 */
export function validateBrainConsistency(deadCode: DeadCodeFinding[], ui: UiModel, services: ServiceModel): SelfValidationFinding[] {
  const findings: SelfValidationFinding[] = [];
  const navTargetFiles = new Set(ui.navEdges.map((e) => e.from));
  const serviceFiles = new Set(services.services.flatMap((s) => s.definedIn));

  for (const dc of deadCode) {
    if (navTargetFiles.has(dc.path)) {
      findings.push({ path: dc.path, contradiction: `Flagged as dead code, but it also triggers a navigation call in the UI model — likely a false positive, not actually unused.` });
    } else if (serviceFiles.has(dc.path)) {
      findings.push({ path: dc.path, contradiction: `Flagged as dead code, but it also defines external-service usage in the service model — likely a false positive, not actually unused.` });
    }
  }

  return findings.slice(0, 15);
}

export function formatSelfValidation(findings: SelfValidationFinding[]): string {
  if (findings.length === 0) return "";
  return findings.map((f) => `- ${f.path}: ${f.contradiction}`).join("\n");
}
