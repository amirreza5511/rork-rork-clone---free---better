/**
 * Critical UX & Product Intelligence Sprint — Section 3 (Product Quality
 * Critic) + Section 7 (UX Quality Score) + Section 14 (Final Completion
 * Gate).
 *
 * Before completion, judge the product like a senior product designer, not
 * a compiler: would a real company publish this, does it feel premium,
 * would users trust it. Honest scope: this is real, bounded static
 * analysis over the actual generated source (structure/variety/hierarchy
 * signals genuinely present or absent in the code) — it is NOT a claim of
 * literally seeing rendered pixels. Reuses `functionalVerification.ts`'s
 * real interactive-wiring findings (a page that's broken cannot be
 * "premium") rather than re-deriving that signal.
 */
import type { FileFunctionalReport } from "@/lib/functionalVerification";

export interface QualitySignal {
  label: string;
  detail: string;
  weight: number;
}

export interface QualityVerdict {
  score: number; // 0-100
  passed: boolean;
  signals: QualitySignal[];
}

const GENERIC_LAYOUT_HINTS = /lorem ipsum|placeholder text|coming soon|TODO: (design|style|layout)/i;
const HIERARCHY_HINTS = /(text-\d?xl|fontSize:\s*(2[4-9]|[3-9]\d)|font-bold|fontWeight:\s*["'`](bold|700|800|900))/;
const SPACING_HINTS = /(gap-\d|padding:|margin:|paddingHorizontal|paddingVertical|space-y-|space-x-)/;
const A11Y_HINTS = /(accessibilityLabel|aria-label|alt=)/;

const QUALITY_THRESHOLD = 60;

/**
 * Computes a real, bounded quality score from actual generated file content
 * plus real functional-wiring evidence — never invented, never a guess
 * dressed up as a number.
 */
export function evaluateProductQuality(files: { path: string; content: string }[], functional: FileFunctionalReport[] | null): QualityVerdict {
  const signals: QualitySignal[] = [];
  let score = 100;

  const uiFiles = files.filter((f) => /\.(tsx|jsx)$/i.test(f.path));
  if (uiFiles.length === 0) {
    return { score: 100, passed: true, signals: [{ label: "no-ui", detail: "no UI files generated this turn — quality critic not applicable", weight: 0 }] };
  }

  const genericHit = uiFiles.find((f) => GENERIC_LAYOUT_HINTS.test(f.content));
  if (genericHit) {
    score -= 30;
    signals.push({ label: "generic-content", detail: `${genericHit.path} contains placeholder/generic content ("lorem ipsum"/"coming soon") — not premium/publishable`, weight: 30 });
  }

  const hierarchyCount = uiFiles.filter((f) => HIERARCHY_HINTS.test(f.content)).length;
  if (hierarchyCount === 0) {
    score -= 20;
    signals.push({ label: "weak-hierarchy", detail: "no visual hierarchy signals (bold/large headings) found across generated UI — screens may look flat", weight: 20 });
  }

  const spacingCount = uiFiles.filter((f) => SPACING_HINTS.test(f.content)).length;
  if (spacingCount === 0) {
    score -= 15;
    signals.push({ label: "weak-spacing", detail: "no spacing signals (gap/padding/margin) found across generated UI — layout may look cramped/cheap", weight: 15 });
  }

  const a11yCount = uiFiles.filter((f) => A11Y_HINTS.test(f.content)).length;
  if (a11yCount === 0 && uiFiles.length > 1) {
    score -= 10;
    signals.push({ label: "no-accessibility", detail: "no accessibility labels found across multiple generated UI files", weight: 10 });
  }

  if (functional) {
    const errorFindings = functional.flatMap((r) => r.findings).filter((f) => f.severity === "error");
    if (errorFindings.length > 0) {
      score -= Math.min(40, errorFindings.length * 15);
      signals.push({ label: "broken-controls", detail: `${errorFindings.length} control(s) are wired but do nothing real — never premium if broken`, weight: Math.min(40, errorFindings.length * 15) });
    }
  }

  score = Math.max(0, score);
  return { score, passed: score >= QUALITY_THRESHOLD, signals };
}

/** Builds the mandatory system-prompt self-critique directive for this turn. */
export function buildQualityCriticInstruction(verdict: QualityVerdict): string {
  if (verdict.passed) {
    return `PRODUCT QUALITY CRITIC (score ${verdict.score}/100): judge this as a senior product designer before calling it done — would a real company publish this, does it feel premium, would users trust it. Current signals are acceptable, but still make this genuinely polished, not just functional.`;
  }
  const lines = verdict.signals.map((s) => `- ${s.detail}`).join("\n");
  return (
    `PRODUCT QUALITY CRITIC (score ${verdict.score}/100, BELOW THRESHOLD ${QUALITY_THRESHOLD}) — do not consider this complete yet:\n${lines}\n` +
    `Ask yourself: would I personally ship this to a paying customer? If not, keep improving the design before finishing.`
  );
}
