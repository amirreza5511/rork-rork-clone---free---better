/**
 * Phase 6 (Choosing the Right Tool for the Job), mobile mirror — same
 * zero-AI-call heuristic as web/src/lib/toolSelector.ts. The phone build
 * engine's tool set is already smaller (MCP + delegate_to_agent +
 * search_project via a prompt convention, no web_search/image/audio/github
 * lookup tools exist there yet), so this currently narrows which CONNECTED
 * MCP tools are worth listing when there are many, plus explains the
 * delegate_to_agent/search_project offer — kept separate from web's file so
 * each platform's actual tool surface stays accurate instead of pretending
 * mobile has tools it doesn't.
 */

export interface McpToolRef {
  serverName: string;
  toolName: string;
  description?: string;
}

import { preferCheaperTools } from "@/lib/toolCostOptimizer";

const STOPWORDS = new Set(["the", "a", "an", "and", "or", "to", "of", "in", "on", "for", "with", "app", "please", "make", "add", "build"]);

function tokens(text: string): Set<string> {
  return new Set(
    text
      .toLowerCase()
      .split(/[^a-z0-9]+/i)
      .filter((w) => w.length > 2 && !STOPWORDS.has(w)),
  );
}

/**
 * When more than a handful of MCP tools are connected, ranks them by keyword
 * overlap with the request instead of dumping the full list unfiltered —
 * mirrors the same "narrow to what's relevant" philosophy as web's optional
 * tool filter. Small connected sets (<=6) are returned as-is: no benefit to
 * filtering, and no risk of hiding a genuinely relevant tool.
 */
export function relevantMcpTools(userText: string, tools: McpToolRef[], max = 6): McpToolRef[] {
  if (tools.length <= max) return tools;
  const req = tokens(userText);
  const scored = tools.map((t) => {
    const words = tokens(`${t.toolName} ${t.description ?? ""}`);
    let score = 0;
    for (const w of words) if (req.has(w)) score += 1;
    return { t, score };
  });
  const relevanceRanked = scored.sort((a, b) => b.score - a.score).map((s) => s.t);
  // Phase 3, Section 20 (Tool Cost Optimizer): once relevance-ranked, prefer free tools before paid ones (a real no-op today since every tool is free — see toolCostOptimizer.ts's honest scope note).
  const costIds = preferCheaperTools(relevanceRanked.map((t) => `${t.serverName}.${t.toolName}`));
  const byId = new Map(relevanceRanked.map((t) => [`${t.serverName}.${t.toolName}`, t]));
  const ranked = costIds.map((id) => byId.get(id)!).filter(Boolean);
  return ranked.slice(0, max);
}

/**
 * AUN2 Phase 3, Section 10 (Tool Selection Intelligence) — before this, no
 * code decided whether THIS request needs a tool call AT ALL before offering
 * the whole list to the model; that judgment was left entirely to the model
 * via the prompt's "use at most once, only if genuinely needed" instruction.
 * This is a real, deterministic, zero-AI-call pre-filter: a request that
 * doesn't reference the project's own files/structure, an outside lookup, or
 * a delegable big task is flagged as "likely no tool needed" so the model's
 * own judgment is backed by an explicit signal instead of unstated hope.
 * Deliberately permissive: this NEVER removes a tool from the offered list,
 * it only adds an honest note — a genuine but unusually-worded request that
 * needs a tool is never blocked by this heuristic.
 */
const TOOL_NEED_SIGNAL = /\b(search|find|look\s*up|check|use|call|delegate|split|team|agent|existing|current|already|file|files|project|repo|codebase|connect(ed)?|mcp|server)\b/i;

export function assessToolNecessity(userText: string): { likelyNeeded: boolean; reason: string } {
  const likelyNeeded = TOOL_NEED_SIGNAL.test(userText);
  return {
    likelyNeeded,
    reason: likelyNeeded
      ? "the request references the project's own files/structure, an outside lookup, or delegation"
      : "the request reads like a self-contained build/edit ask with no signal that a tool is needed",
  };
}

export function formatToolSelectionNote(offeredCount: number, totalCount: number): string {
  if (totalCount === 0) return "";
  if (offeredCount >= totalCount) {
    return `TOOL SELECTION (Phase 6): all ${totalCount} connected MCP tool(s) offered this turn.`;
  }
  return `TOOL SELECTION (Phase 6): offering the ${offeredCount} of ${totalCount} connected MCP tool(s) most relevant to this request.`;
}
