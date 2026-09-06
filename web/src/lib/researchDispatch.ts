/**
 * AUN2 Phase 4 (Autonomous Research Engine), Section 4 — Multi-Source
 * Retrieval, live trigger. Mirrors expo/lib/researchDispatch.ts exactly.
 *
 * Before this file, `researchOrchestration.ts`'s `runParallelResearch` could
 * only PROCESS sources that were already fetched — nothing decided to FIRE
 * more than one real concurrent MCP call for the same question. This module
 * is that real, live trigger: given the servers the user has connected and
 * the ONE research call already made, it looks for OTHER connected servers
 * that are BOTH classified as research-shaped (Section 27's already-CLOSED
 * `classifyResearchCall`) AND expose a tool with the exact same name as the
 * one already called — a real, conservative same-shape match, never a guess
 * at an incompatible schema — and fires those additional calls concurrently
 * via `Promise.all`, bounded to a small cap so one request can't fan out
 * unboundedly. Each secondary call is independently try/caught: a failure on
 * one extra source never blocks the primary result the user is waiting on.
 */
import type { McpServer } from "@/lib/mcp";
import { callMcpTool } from "@/lib/mcp";
import { classifyResearchCall } from "@/lib/toolResearch";
import { runParallelResearch, formatParallelResearch, type ParallelResearchSource } from "@/lib/researchOrchestration";

const MAX_SECONDARY_SOURCES = 2;

/**
 * Finds other connected, research-classified servers exposing the SAME tool
 * name as the one just called, and fires them concurrently — the real
 * "multiple sources at once" trigger this section named as missing.
 */
export async function findAdditionalResearchSources(
  servers: McpServer[],
  primaryServerName: string,
  toolName: string,
  toolArgs: Record<string, unknown>,
): Promise<{ label: string; rawOutput: string }[]> {
  const candidates = servers.filter(
    (s) =>
      s.name !== primaryServerName &&
      classifyResearchCall(s.name, toolName).isResearch &&
      s.tools.some((t) => t.name === toolName),
  ).slice(0, MAX_SECONDARY_SOURCES);
  if (candidates.length === 0) return [];
  const results = await Promise.all(
    candidates.map(async (s) => {
      try {
        const raw = await callMcpTool(s, toolName, toolArgs);
        return { label: s.name, rawOutput: String(raw) };
      } catch {
        return null;
      }
    }),
  );
  return results.filter((r): r is { label: string; rawOutput: string } => r !== null);
}

/**
 * Runs the real live-trigger + parallel-processing pipeline: fires any
 * additional matching sources concurrently, merges with the primary result
 * through the already-CLOSED `runParallelResearch`, and returns a formatted
 * note. Never throws — a dispatch failure degrades to the primary-only
 * result, never blocks the user's real answer.
 */
export async function dispatchMultiSourceResearch(
  servers: McpServer[],
  primaryServerName: string,
  toolName: string,
  toolArgs: Record<string, unknown>,
  primaryRawOutput: string,
): Promise<string> {
  let extra: { label: string; rawOutput: string }[] = [];
  try {
    extra = await findAdditionalResearchSources(servers, primaryServerName, toolName, toolArgs);
  } catch {
    extra = [];
  }
  const sources: ParallelResearchSource[] = [
    { label: primaryServerName, rawOutput: primaryRawOutput },
    ...extra,
  ];
  const result = await runParallelResearch(sources);
  return extra.length > 0 ? formatParallelResearch(result) : "";
}
