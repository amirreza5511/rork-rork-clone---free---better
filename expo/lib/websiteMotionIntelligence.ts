/**
 * AUN Website Sprint — Section 7 (Animation and Motion Intelligence).
 *
 * Real, bounded static-analysis signals over generated website source
 * detecting professional vs. careless animation/motion usage — reusing the
 * same conservative, evidence-only philosophy as Section 5/6's modules.
 * Honest scope: real static source analysis, not a claim of literally
 * observing motion play out on a screen — no such runtime-rendering harness
 * exists in this environment.
 */

export interface MotionSignal {
  label: string;
  detail: string;
  weight: number;
}

export interface MotionAssessment {
  usesAnimation: boolean;
  signals: MotionSignal[];
}

const ANIMATION_LIB_RE = /(from\s+["']framer-motion["']|from\s+["']gsap["']|Animated\.(timing|spring|decay)|withTiming|withSpring|useAnimatedStyle)/;
const REDUCED_MOTION_RE = /(prefers-reduced-motion|useReducedMotion|AccessibilityInfo\.isReduceMotionEnabled)/;
const REPEATED_INFINITE_RE = /(repeat:\s*Infinity|repeat:\s*-1|animationIterationCount:\s*["']?infinite)/gi;
const HEAVY_TRANSITION_COUNT_RE = /(transition|animate)\s*[:=]/g;
const DURATION_HINT_RE = /duration:\s*(\d+)/g;

/**
 * Scans actual generated UI file content for real animation-library usage
 * and the specific real concerns this section names — accessibility
 * (reduced-motion respect), restraint (no unbounded infinite loops), and
 * intentionality (a stated duration, not a bare unconfigured animation).
 */
export function assessMotionIntelligence(files: { path: string; content: string }[]): MotionAssessment {
  const uiFiles = files.filter((f) => /\.(tsx|jsx)$/i.test(f.path));
  const motionFiles = uiFiles.filter((f) => ANIMATION_LIB_RE.test(f.content));
  if (motionFiles.length === 0) {
    return { usesAnimation: false, signals: [] };
  }

  const signals: MotionSignal[] = [];

  const hasReducedMotionRespect = motionFiles.some((f) => REDUCED_MOTION_RE.test(f.content));
  if (!hasReducedMotionRespect) {
    signals.push({ label: "no-reduced-motion-support", detail: "animation code found with no reduced-motion accessibility check — users who need less motion have no accommodation", weight: 20 });
  }

  const infiniteHits = motionFiles.filter((f) => REPEATED_INFINITE_RE.test(f.content));
  REPEATED_INFINITE_RE.lastIndex = 0;
  if (infiniteHits.length > 0) {
    signals.push({ label: "unbounded-infinite-animation", detail: `${infiniteHits.map((f) => f.path).join(", ")} run an infinitely repeating animation — a real risk of distracting, never-settling motion`, weight: 15 });
  }

  let totalTransitions = 0;
  let totalDurationsDeclared = 0;
  for (const f of motionFiles) {
    totalTransitions += f.content.match(HEAVY_TRANSITION_COUNT_RE)?.length ?? 0;
    totalDurationsDeclared += f.content.match(DURATION_HINT_RE)?.length ?? 0;
  }
  if (totalTransitions > 0 && totalDurationsDeclared === 0) {
    signals.push({ label: "unconfigured-animation", detail: "animation/transition usage found with no explicit duration declared anywhere — likely relying on defaults rather than a deliberate motion design", weight: 10 });
  }

  return { usesAnimation: true, signals };
}

export function formatMotionAssessment(assessment: MotionAssessment): string {
  if (!assessment.usesAnimation) {
    return "ANIMATION AND MOTION INTELLIGENCE: no animation-library usage detected in the generated UI.";
  }
  if (assessment.signals.length === 0) {
    return "ANIMATION AND MOTION INTELLIGENCE: real animation usage detected with reduced-motion support, bounded duration, and no unbounded infinite loops — no blocking issues found.";
  }
  const lines = assessment.signals.map((s) => `- ${s.detail}`).join("\n");
  return `ANIMATION AND MOTION INTELLIGENCE — real issues found in the generated motion code:\n${lines}`;
}
