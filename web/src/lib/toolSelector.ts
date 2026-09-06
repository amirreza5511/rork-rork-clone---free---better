/**
 * Phase 6 (Choosing the Right Tool for the Job) — a zero-AI-call heuristic
 * that decides which OPTIONAL lookup tools actually apply to this request,
 * instead of always dumping every tool definition into every call regardless
 * of relevance. Core tools (project search, connected services, MCP,
 * companion relay, delegate_to_agent, Google when connected) are unaffected —
 * they're already gated by real state (connection/config), not this filter.
 * This only narrows the small set of generic "go look something up" tools
 * that were previously offered unconditionally on every single turn.
 *
 * Deliberately permissive at the boundary: keyword misses fail OPEN for
 * web_search (research-flavoured asks are common and cheap to allow) but the
 * others stay OFF unless a real signal is present — the goal is fewer
 * irrelevant tools cluttering the model's choice, not blocking anything it
 * would legitimately need.
 */

import { preferCheaperTools } from "@/lib/toolCostOptimizer";

export type OptionalToolName =
  | "web_search"
  | "search_free_images"
  | "search_free_audio"
  | "github_find_templates"
  | "awesome_list_lookup";

export const OPTIONAL_TOOL_NAMES: OptionalToolName[] = [
  "web_search",
  "search_free_images",
  "search_free_audio",
  "github_find_templates",
  "awesome_list_lookup",
];

const KEYWORDS: Record<OptionalToolName, RegExp> = {
  web_search:
    /\b(latest|current|today|now|news|price|prices|release|released|version|update[ds]?|202\d|recent(ly)?|real[- ]?time|live data|research)\b/i,
  search_free_images:
    /\b(image|images|photo|photos|picture|pictures|icon|icons|illustration|artwork|gallery|stock photo|thumbnail|banner)\b/i,
  search_free_audio:
    /\b(audio|music|sound|sounds|sfx|song|soundtrack|voice[- ]?over|jingle|background music)\b/i,
  github_find_templates:
    /\b(template|starter|boilerplate|example project|reference repo|clone of|starting point)\b/i,
  awesome_list_lookup:
    /\b(best library|which library|recommend a library|proven library|awesome list|which framework|popular library)\b/i,
};

/**
 * AUN2 Phase 3, Section 10 (Tool Selection Intelligence) — mirrors
 * expo/lib/toolSelector.ts's assessToolNecessity. A real, deterministic
 * pre-filter judging whether THIS request likely needs any tool at all,
 * distinct from `relevantOptionalTools`'s per-tool relevance filter above —
 * this is a coarser "needs a tool at all" signal surfaced to the model as an
 * honest note, never used to actually remove a tool from the offered set.
 */
const TOOL_NEED_SIGNAL = /\b(search|find|look\s*up|check|use|call|delegate|split|team|agent|existing|current|already|file|files|project|repo|codebase|connect(ed)?|mcp|server|research|latest|news|price|docs?|documentation|api|library|package)\b/i;

export function assessToolNecessity(userText: string): { likelyNeeded: boolean; reason: string } {
  const likelyNeeded = TOOL_NEED_SIGNAL.test(userText);
  return {
    likelyNeeded,
    reason: likelyNeeded
      ? "the request references the project's own files/structure, an outside lookup, or delegation"
      : "the request reads like a self-contained build/edit ask with no signal that a tool is needed",
  };
}

/** Returns the subset of optional tools worth offering this turn, based on the request text. */
export function relevantOptionalTools(userText: string): Set<OptionalToolName> {
  const selected = new Set<OptionalToolName>();
  for (const name of OPTIONAL_TOOL_NAMES) {
    if (KEYWORDS[name].test(userText)) selected.add(name);
  }
  return selected;
}

/**
 * AUN2 Phase 3, Section 20 (Tool Cost Optimizer) — once a set of optional
 * tools is selected above, orders them so free tools are tried before paid
 * ones. Real no-op today (every tool here is free — see
 * toolCostOptimizer.ts's honest scope note), but genuine working
 * infrastructure for the moment a paid optional tool is added.
 */
export function orderOptionalToolsByCost(selected: Set<OptionalToolName>): OptionalToolName[] {
  return preferCheaperTools([...selected]) as OptionalToolName[];
}

/** Plain-language note explaining which optional tools were offered and why (Phase 6 visibility). */
export function formatToolSelectionNote(selected: Set<OptionalToolName>): string {
  if (selected.size === 0) {
    return "TOOL SELECTION (Phase 6): no optional lookup tool (web search, image/audio search, templates, library lookup) matched this request — only core project/service tools are offered this turn.";
  }
  return `TOOL SELECTION (Phase 6): offering ${[...selected].join(", ")} this turn because the request mentions matching content — other optional lookup tools are withheld as not relevant.`;
}
