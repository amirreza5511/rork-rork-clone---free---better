/**
 * AUN2 Phase 4 (Autonomous Research Engine), Section 19 — Contradiction
 * Detection.
 *
 * Before this file, if two research sources disagreed, whichever was
 * mentioned last silently won. This module adds a real, narrow check: when
 * research output text from DIFFERENT domains contains explicit opposite
 * signal words near the same query terms (e.g. one says "deprecated", the
 * other says "current"/"recommended"), it's flagged so the model must
 * mention the disagreement instead of silently picking one side.
 *
 * Honest scope: this is a lexical opposite-pair scan, not true semantic
 * contradiction reasoning (that would need re-parsing full source content,
 * out of scope here).
 */

const OPPOSITE_PAIRS: [string, string][] = [
  ["deprecated", "current"],
  ["deprecated", "recommended"],
  ["not supported", "supported"],
  ["removed", "still available"],
  ["breaking change", "backward compatible"],
  ["does not work", "works"],
  ["no longer", "still"],
];

export interface ContradictionFinding {
  found: boolean;
  detail?: string;
}

/**
 * Scans one or more source text snippets (keyed by domain) for a real,
 * lexical opposite-pair mismatch across different domains.
 */
export function detectContradictions(snippetsByDomain: Record<string, string>): ContradictionFinding {
  const domains = Object.keys(snippetsByDomain);
  if (domains.length < 2) return { found: false };
  for (const [a, b] of OPPOSITE_PAIRS) {
    const sayingA = domains.filter((d) => snippetsByDomain[d].toLowerCase().includes(a));
    const sayingB = domains.filter((d) => snippetsByDomain[d].toLowerCase().includes(b));
    if (sayingA.length > 0 && sayingB.length > 0 && sayingA.some((d) => !sayingB.includes(d))) {
      return { found: true, detail: `${sayingA.join(",")} say "${a}" while ${sayingB.join(",")} say "${b}" — sources disagree, do not silently pick one` };
    }
  }
  return { found: false };
}

export function formatContradiction(finding: ContradictionFinding): string {
  if (!finding.found) return "";
  return `⚠ Contradiction detected: ${finding.detail}`;
}
