/**
 * Smart Model Routing (blueprint layer 10 — Model Router).
 *
 * The effort budget (effortBudget.ts) already sizes HOW MUCH room a request
 * gets (tool rounds, debug rounds). This adds an actual ROUTING decision on
 * top: which tier of model handles it. Simple/standard requests are routed to
 * the fastest capable provider tier; only "complex" requests (or an explicit
 * escalation, e.g. a debug round that already failed once) are routed to the
 * strongest tier. Zero new AI calls — pure reordering of the existing
 * fallbackChain() by provider identity, so nothing about failover/consent/
 * cooldowns changes, only the ORDER simple requests try providers in.
 */

import type { ChatEndpoint, ProviderId } from "@/lib/providers";
import type { EffortLevel } from "@/lib/effortBudget";

export type ModelTier = "light" | "standard" | "heavy";

/**
 * Providers considered "light" (fast, cheap, best for simple/standard asks)
 * vs "heavy" (strongest reasoning, reserved for complex work). Order within
 * a tier is preserved from the caller's chain — this only re-buckets, never
 * invents a new provider or drops one.
 */
const LIGHT_TIER: ReadonlySet<ProviderId> = new Set<ProviderId>(["groq", "cerebras", "gemini", "cohere"]);
const HEAVY_TIER: ReadonlySet<ProviderId> = new Set<ProviderId>(["free", "anthropic", "openai", "mistral", "openrouter"]);

export function tierOf(provider: ProviderId): ModelTier {
  if (LIGHT_TIER.has(provider)) return "light";
  if (HEAVY_TIER.has(provider)) return "heavy";
  return "standard";
}

/** Maps an effort level to the tier that should be TRIED FIRST. */
export function preferredTierFor(level: EffortLevel): ModelTier {
  if (level === "complex") return "heavy";
  if (level === "simple") return "light";
  return "standard";
}

export interface RouteExplanation {
  tier: ModelTier;
  reason: string;
}

export function explainRoute(level: EffortLevel): RouteExplanation {
  const tier = preferredTierFor(level);
  if (tier === "heavy") {
    return { tier, reason: `"${level}" effort — routed to the strongest available model first (genuine reasoning needed).` };
  }
  if (tier === "light") {
    return { tier, reason: `"${level}" effort — routed to the fastest/cheapest available model first (simple, well-understood ask).` };
  }
  return { tier, reason: `"${level}" effort — standard-tier model tried first.` };
}

/**
 * Reorders an already-resolved fallback chain so the tier matching this
 * request's effort level is tried FIRST, without dropping, adding, or
 * skipping any provider — every entry in `chain` stays in the result exactly
 * once. Failover order among providers WITHIN a tier is unchanged (fastest
 * configured provider in that tier still leads).
 */
export function routeChainByEffort(chain: ChatEndpoint[], level: EffortLevel): ChatEndpoint[] {
  if (chain.length <= 1) return chain;
  const preferred = preferredTierFor(level);
  const preferredEndpoints = chain.filter((e) => tierOf(e.provider) === preferred);
  const rest = chain.filter((e) => tierOf(e.provider) !== preferred);
  if (preferredEndpoints.length === 0) return chain; // nothing configured in the preferred tier — leave chain untouched
  return [...preferredEndpoints, ...rest];
}
