/**
 * Smart Model Routing (blueprint layer 10 — Model Router, phone mirror of
 * web/src/lib/modelRouter.ts).
 *
 * The effort budget (effortBudget.ts) already sizes HOW MUCH room a request
 * gets (tool rounds, debug rounds). This adds an actual ROUTING decision on
 * top: which tier of model should handle it. Unlike web (which has a
 * multi-provider vault to reorder), the phone app only ever talks to one
 * gateway (the Rork Toolkit proxy) — so routing here means passing an
 * explicit tier hint on every completion request so the gateway can pick a
 * lighter/faster model for simple asks and reserve its strongest model for
 * genuinely hard ones, instead of always using one fixed model regardless of
 * effort. Zero new AI calls — this only annotates the SAME request that was
 * already going to be sent.
 */

import type { EffortLevel } from "./effortBudget";

export type ModelTier = "light" | "standard" | "heavy";

/** Maps an effort level to the tier that should handle this request. */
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
    return { tier, reason: `"${level}" effort — routed to the strongest available model (genuine reasoning needed).` };
  }
  if (tier === "light") {
    return { tier, reason: `"${level}" effort — routed to the fastest/cheapest available model (simple, well-understood ask).` };
  }
  return { tier, reason: `"${level}" effort — standard-tier model.` };
}
