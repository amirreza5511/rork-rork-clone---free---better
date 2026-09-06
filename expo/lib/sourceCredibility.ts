/**
 * AUN2 Phase 4 (Autonomous Research Engine), Section 16 — Source Credibility
 * Ranking.
 *
 * Before this file, every citation (Section 17) was treated as equally
 * trustworthy. This module adds a real, narrow domain-shape heuristic —
 * official docs/standards bodies rank highest, source-hosting/package
 * registries next, general web lowest — so downstream contradiction
 * handling (Section 19) has a real signal for which source to prefer.
 * Honest scope: this is domain-shape heuristic, not a live reputation/trust
 * score service (no such service is available from this environment).
 */
import type { Citation } from "@/lib/citationEngine";

export type CredibilityTier = "official" | "hosting" | "community" | "unknown";

export interface RankedCitation extends Citation {
  tier: CredibilityTier;
}

const OFFICIAL_SIGNATURES = [".dev", "docs.", "developer.", "learn.microsoft.com", "developer.apple.com", "developer.mozilla.org", "w3.org", "ietf.org", "reactnative.dev", "expo.dev", "nodejs.org", "python.org"];
const HOSTING_SIGNATURES = ["github.com", "npmjs.com", "pypi.org", "crates.io", "gitlab.com"];
const COMMUNITY_SIGNATURES = ["stackoverflow.com", "reddit.com", "medium.com", "dev.to", "hashnode.com"];

/** Ranks each citation's domain by a real, checkable tier — not an invented trust score. */
export function rankSourceCredibility(citations: Citation[]): RankedCitation[] {
  return citations.map((c) => {
    const d = c.domain.toLowerCase();
    if (OFFICIAL_SIGNATURES.some((sig) => d.includes(sig))) return { ...c, tier: "official" };
    if (HOSTING_SIGNATURES.some((sig) => d.includes(sig))) return { ...c, tier: "hosting" };
    if (COMMUNITY_SIGNATURES.some((sig) => d.includes(sig))) return { ...c, tier: "community" };
    return { ...c, tier: "unknown" };
  });
}

const TIER_ORDER: Record<CredibilityTier, number> = { official: 0, hosting: 1, community: 2, unknown: 3 };

/** Sorts ranked citations most-credible first — stable for equal tiers. */
export function sortByCredibility(ranked: RankedCitation[]): RankedCitation[] {
  return [...ranked].sort((a, b) => TIER_ORDER[a.tier] - TIER_ORDER[b.tier]);
}

export function formatCredibility(ranked: RankedCitation[]): string {
  if (ranked.length === 0) return "";
  const sorted = sortByCredibility(ranked);
  return `Source credibility: ${sorted.map((c) => `${c.domain} (${c.tier})`).join(", ")}`;
}
