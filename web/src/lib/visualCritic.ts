/**
 * AUN Website Sprint — Section 3 (Multi-Agent Website Team), Visual Critic role
 * execution logic. Reuses productQualityCritic.ts's real static-analysis
 * signals rather than duplicating them — this module's only job is to turn
 * that verdict into a role-scoped critique note the visual_critic agent
 * produces as its output, and a pass/fail gate other roles' merges can check.
 */
import { evaluateProductQuality, type QualityVerdict } from "@/lib/productQualityCritic";
import type { FileFunctionalReport } from "@/lib/functionalVerification";
import { evaluateVisualDesignIntelligence, formatVisualDesignSignals } from "@/lib/websiteVisualDesignIntelligence";

export interface VisualCritiqueNote {
  role: "visual_critic";
  verdict: QualityVerdict;
  note: string;
}

/** Produces the visual_critic agent's real, evidence-based output from the actual generated files, folding in Section 5's advanced website-design signals alongside the base product-quality verdict. */
export function runVisualCritique(files: { path: string; content: string }[], functional: FileFunctionalReport[] | null): VisualCritiqueNote {
  const verdict = evaluateProductQuality(files, functional);
  const designSignals = evaluateVisualDesignIntelligence(files);
  const combinedPassed = verdict.passed && designSignals.length === 0;
  const note = combinedPassed
    ? `Visual critique PASSED (score ${verdict.score}/100) — no blocking visual/structural issues found in the generated UI.`
    : `Visual critique FAILED (score ${verdict.score}/100): ${[...verdict.signals.map((s) => s.detail), ...designSignals.map((s) => s.detail)].join("; ")}`;
  return { role: "visual_critic", verdict: { ...verdict, passed: combinedPassed }, note: combinedPassed ? note : `${note}\n${formatVisualDesignSignals(designSignals)}` };
}
