/**
 * AUN2 Phase 3 (Tool Intelligence Platform), Section 27 — Internet Research
 * Integration.
 *
 * Before this file, mobile's ONLY path to live web content was an ad hoc MCP
 * call to a connected "Fetch"-style server (no dedicated recognition that
 * this IS a research call, vs. any other MCP tool). This module adds a real,
 * narrow classification layer so a research-shaped call is recognized and
 * labeled consistently wherever it's dispatched, instead of being invisible
 * inside the general MCP call path.
 *
 * Honest scope note: this does NOT duplicate Phase 4 (Autonomous Research
 * Engine, a separate not-yet-started phase covering source credibility,
 * citation tracking, contradiction detection, etc). This section's job is
 * narrower and already-real: recognizing when a tool call IS research so it
 * can be tagged/governed like one, reusing the SAME security/recovery/budget
 * machinery every other tool call already goes through (Sections 17/20/35) —
 * not a separate research pipeline.
 */

/** Server-name/tool-name substrings that mark a call as internet research. */
const RESEARCH_SIGNATURES = ["fetch", "web_search", "browse", "search_web", "google", "brave"];

export interface ResearchClassification {
  isResearch: boolean;
  /** Which signature matched, for an honest audit trail. */
  matchedSignature?: string;
}

/**
 * Classifies an MCP/tool call as internet research or not, from its server
 * and tool name. Deliberately conservative substring match — false negatives
 * (a research call not recognized) are safe; the call still runs normally
 * through the existing tool path, just without the research label.
 */
export function classifyResearchCall(serverName: string, toolName: string): ResearchClassification {
  const haystack = `${serverName} ${toolName}`.toLowerCase();
  const matched = RESEARCH_SIGNATURES.find((sig) => haystack.includes(sig));
  return matched ? { isResearch: true, matchedSignature: matched } : { isResearch: false };
}

/** Tags a tool result string with a research provenance note, honestly. */
export function formatResearchNote(classification: ResearchClassification, serverName: string, toolName: string): string {
  if (!classification.isResearch) return "";
  return `[internet research via ${serverName}.${toolName}, one governed tool among many — same budget/security/recovery rules as every other tool call]`;
}
