/**
 * AUN2 Project Brain phase (web mirror) — Section 30: Brain Self-Validation.
 * See expo/lib/brainSelfValidation.ts for the full header — logic is
 * byte-identical.
 */
import type { DeadCodeFinding } from "@/lib/projectHealth";
import type { UiModel } from "@/lib/uiIntelligence";
import type { ServiceModel } from "@/lib/serviceIntelligence";

export interface SelfValidationFinding {
  path: string;
  contradiction: string;
}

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
