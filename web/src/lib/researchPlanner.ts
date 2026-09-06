/**
 * AUN2 Phase 4 (Autonomous Research Engine), Sections 2/3 — Research Planner /
 * Research Strategy Engine.
 *
 * Before this file, a research-shaped tool call (Phase 3 Section 27's
 * `toolResearch.ts`) was only classified/labeled — nothing decided WHAT to
 * research or WHICH approach to prefer first. This module adds two small,
 * real, deterministic decisions: does this query even need external research
 * (vs. the app's own docs/code), and if so, should project docs be checked
 * before spending a real web/MCP call.
 */

export interface ResearchPlan {
  /** Whether this query looks like it needs outside research at all. */
  needsResearch: boolean;
  /** Why the planner decided this — an honest, checkable reason. */
  reason: string;
  /** Preferred order of sources to try, cheapest/most-authoritative first. */
  strategy: "docs-first" | "direct-web";
}

const RESEARCH_SIGNALS = [
  "latest version", "how does", "documentation", "docs for", "changelog",
  "release notes", "deprecated", "breaking change", "best practice",
  "compatible with", "supports", "api for", "sdk for", "error:", "exception",
];

const DOCS_FIRST_SIGNALS = ["how do i", "how does", "what is", "usage", "example", "api for", "sdk for"];

/**
 * Decides whether a query is research-shaped and which strategy to try
 * first. Deliberately conservative: a query with no matched signal is still
 * allowed to reach a real research tool call (this never blocks anything) —
 * it just won't be pre-labeled as research-needed.
 */
export function planResearch(query: string): ResearchPlan {
  const q = query.toLowerCase().trim();
  if (!q) return { needsResearch: false, reason: "empty query", strategy: "direct-web" };
  const matched = RESEARCH_SIGNALS.find((sig) => q.includes(sig));
  const docsFirst = DOCS_FIRST_SIGNALS.some((sig) => q.includes(sig));
  if (!matched) {
    return { needsResearch: false, reason: "no research-shaped signal matched — likely answerable from existing project/model knowledge", strategy: "direct-web" };
  }
  return {
    needsResearch: true,
    reason: `matched research signal "${matched}"`,
    strategy: docsFirst ? "docs-first" : "direct-web",
  };
}

export function formatResearchPlan(plan: ResearchPlan): string {
  if (!plan.needsResearch) return "";
  return `[research plan: ${plan.strategy === "docs-first" ? "check project docs first, then web" : "direct web/MCP research"} — ${plan.reason}]`;
}
