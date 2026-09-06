/**
 * Critical UX & Product Intelligence Sprint — Section 11 (Premium Design
 * Intelligence), deepened beyond `productQualityCritic.ts`'s scoring-only
 * pass. That module says HOW BAD a composition looks (a number); this
 * module recognizes WHICH specific template-feeling pattern is present and
 * gives a concrete real replacement instruction for it — not just "improve
 * the score" but "here is exactly what's wrong and what a premium version
 * looks like instead". Reuses `productQualityCritic.ts`'s real hint
 * regexes as sub-signals rather than re-deriving them.
 */

export interface DesignReplacementFinding {
  pattern: string;
  detail: string;
  replacement: string;
}

const CENTERED_HERO_ONLY_RE = /<(View|div)[^>]*>\s*<Text[^>]*>[^<]{0,40}<\/Text>\s*<Text[^>]*>[^<]{0,80}<\/Text>\s*<\/(View|div)>/i;
const SINGLE_FONT_WEIGHT_RE = /font-bold|fontWeight:\s*["'`]bold["'`]/g;
const NO_IMAGERY_RE = /<(Image|img)\b/i;
const FLAT_CARD_RE = /(bg-white|backgroundColor:\s*["'`]#fff["'`])[^]*?(bg-white|backgroundColor:\s*["'`]#fff["'`])/i;
const NO_SHADOW_RE = /(shadow-|boxShadow:|elevation:)/i;

/**
 * Scans real generated UI content for specific template-feeling patterns
 * this section names, and gives a concrete replacement direction for each
 * — not a score, an actual instruction for what to build instead.
 */
export function detectTemplatePatterns(files: { path: string; content: string }[]): DesignReplacementFinding[] {
  const findings: DesignReplacementFinding[] = [];
  const uiFiles = files.filter((f) => /\.(tsx|jsx)$/i.test(f.path));

  for (const f of uiFiles) {
    if (CENTERED_HERO_ONLY_RE.test(f.content) && !NO_IMAGERY_RE.test(f.content)) {
      findings.push({
        pattern: "centered-title-subtitle-only-hero",
        detail: `${f.path} has a hero section that is only a centered title + subtitle with no imagery/illustration/visual anchor — this is the single most recognizable "AI template" shape`,
        replacement: "give the hero a real visual anchor (a relevant image, illustration, product shot, or distinctive gradient/shape composition), and break perfect center-alignment with an asymmetric layout where it fits the content",
      });
    }
    const boldMatches = f.content.match(SINGLE_FONT_WEIGHT_RE);
    if (boldMatches && boldMatches.length > 4 && !NO_SHADOW_RE.test(f.content)) {
      findings.push({
        pattern: "uniform-bold-no-depth",
        detail: `${f.path} repeats the same bold-weight treatment everywhere with no shadow/elevation/depth cues — flat and undifferentiated`,
        replacement: "vary type weight/size deliberately across a real hierarchy (one dominant statement, supporting text clearly secondary), and add real depth (subtle shadow/elevation on cards, layered surfaces) instead of flat same-weight blocks",
      });
    }
    if (FLAT_CARD_RE.test(f.content) && !NO_SHADOW_RE.test(f.content)) {
      findings.push({
        pattern: "flat-white-cards-no-depth",
        detail: `${f.path} stacks multiple plain white cards with no shadow/border/depth distinguishing them from the background`,
        replacement: "give cards real depth (shadow, subtle border, or a distinct surface color) so they read as separate, tappable surfaces, not just outlined rectangles",
      });
    }
  }
  return findings;
}

/** Builds the concrete redesign instruction — what to replace, with what. */
export function buildPremiumReplacementDirective(findings: DesignReplacementFinding[]): string | null {
  if (findings.length === 0) return null;
  const lines = findings.map((f) => `- [${f.pattern}] ${f.detail}\n  → REPLACE WITH: ${f.replacement}`).join("\n");
  return (
    `PREMIUM DESIGN REPLACEMENT: this composition reads as a generic AI template, not a premium product. Specific patterns found and their real replacements:\n${lines}\n` +
    `Do not just tweak spacing — actually replace these specific patterns with the stated alternatives.`
  );
}
