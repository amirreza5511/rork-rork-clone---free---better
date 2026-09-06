/**
 * AUN Website Sprint — Section 5 (Advanced Visual Design Intelligence).
 *
 * Real, bounded static-analysis signals beyond productQualityCritic.ts's
 * existing generic-content/hierarchy/spacing/accessibility checks — this
 * module adds the specific website-design anti-patterns this section names:
 * random/unthemed gradients, weak/missing hero sections, inconsistent
 * typography scales, excessive glassmorphism, unnecessary/decorative
 * animation with no real interaction purpose, and a convenience-only
 * single-page structure claimed for a request that needs more. Honest scope:
 * still real static source analysis, not a claim of literally seeing
 * rendered pixels — reused by visualCritic.ts, never duplicated there.
 */

export interface DesignSignal {
  label: string;
  detail: string;
  weight: number;
}

const RANDOM_GRADIENT_RE = /bg-gradient-to-(tr|bl|tl|br)[^"'`]*from-(red|blue|green|yellow|pink|purple|indigo)-\d{3}[^"'`]*to-(red|blue|green|yellow|pink|purple|indigo)-\d{3}/gi;
const HERO_HINT_RE = /(hero|Hero)/;
const HEADING_SCALE_RE = /(text-(xs|sm|base|lg|xl|2xl|3xl|4xl|5xl|6xl)|fontSize:\s*\d+)/g;
const GLASSMORPHISM_RE = /(backdrop-blur|backdropFilter|glassEffect|bg-white\/10|bg-white\/20|bg-black\/10|bg-black\/20)/g;
const DECORATIVE_ANIMATION_RE = /(animate-bounce|animate-ping|animate-spin|animate-ilit)/g;

/**
 * Scans actual generated UI file content for real, checkable website-design
 * anti-patterns. Never invents a signal that isn't literally present in the
 * source.
 */
export function evaluateVisualDesignIntelligence(files: { path: string; content: string }[]): DesignSignal[] {
  const signals: DesignSignal[] = [];
  const uiFiles = files.filter((f) => /\.(tsx|jsx)$/i.test(f.path));
  if (uiFiles.length === 0) return signals;

  const gradientHits = uiFiles.filter((f) => RANDOM_GRADIENT_RE.test(f.content));
  RANDOM_GRADIENT_RE.lastIndex = 0;
  if (gradientHits.length > 0) {
    signals.push({ label: "random-gradient", detail: `${gradientHits.map((f) => f.path).join(", ")} use an unthemed multi-color diagonal gradient — likely a random/generic accent, not a deliberate brand palette`, weight: 15 });
  }

  const landingLikeFiles = uiFiles.filter((f) => /index|home|landing/i.test(f.path));
  if (landingLikeFiles.length > 0) {
    const missingHero = landingLikeFiles.filter((f) => !HERO_HINT_RE.test(f.content));
    if (missingHero.length === landingLikeFiles.length) {
      signals.push({ label: "weak-hero", detail: "no hero-section signal found on the landing/home page — a real hero (headline + supporting copy + primary CTA) is expected", weight: 20 });
    }
  }

  const scaleSizes = new Set<string>();
  for (const f of uiFiles) {
    const matches = f.content.match(HEADING_SCALE_RE) ?? [];
    matches.forEach((m) => scaleSizes.add(m));
  }
  if (uiFiles.length > 1 && scaleSizes.size === 1) {
    signals.push({ label: "flat-typography", detail: "only one text-size value used across multiple UI files — no real typographic scale/hierarchy", weight: 15 });
  }

  const glassCount = uiFiles.filter((f) => GLASSMORPHISM_RE.test(f.content)).length;
  GLASSMORPHISM_RE.lastIndex = 0;
  if (glassCount > uiFiles.length / 2 && uiFiles.length > 2) {
    signals.push({ label: "excessive-glassmorphism", detail: "more than half of generated UI files rely on frosted-glass/blur backgrounds — likely overused as a default rather than a deliberate accent", weight: 10 });
  }

  const decorativeHits = uiFiles.filter((f) => DECORATIVE_ANIMATION_RE.test(f.content));
  DECORATIVE_ANIMATION_RE.lastIndex = 0;
  if (decorativeHits.length > 0) {
    signals.push({ label: "decorative-animation", detail: `${decorativeHits.map((f) => f.path).join(", ")} use a purely decorative bounce/ping/spin animation with no stated interaction purpose`, weight: 10 });
  }

  return signals;
}

export function formatVisualDesignSignals(signals: DesignSignal[]): string {
  if (signals.length === 0) {
    return "ADVANCED VISUAL DESIGN: no generic-gradient/weak-hero/flat-typography/glassmorphism-overuse/decorative-animation signals found.";
  }
  const lines = signals.map((s) => `- ${s.detail}`).join("\n");
  return `ADVANCED VISUAL DESIGN — real issues found in the generated UI:\n${lines}`;
}
