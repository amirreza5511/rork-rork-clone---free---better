/**
 * AUN2 Phase 3 (Tool Intelligence Platform), Section 1 — Tool Runtime.
 * Before this file, web's MCP dispatch logic (capability check + call +
 * error formatting) was duplicated inline at BOTH of aiEngine.ts's two
 * tool-round loops (the streaming path and the plain agent-loop path) —
 * confirmed via direct read, same ~6 lines written twice. This extracts
 * that ONE real dispatch path into its own standalone, independently
 * tested module returning the Section 2 `ToolResult` shape, so both call
 * sites now share one implementation instead of two copies that could
 * silently drift apart.
 *
 * Honest scope note: web's `search_project`/`web_search`/`delegate_to_agent`/
 * service-tool dispatch branches are NOT extracted here — they're each
 * genuinely different per call site (different signatures, different
 * platform-specific helpers like `execDelegateToAgent`/`execServiceTool`)
 * and extracting them would mean passing in ~10 unrelated dependencies for
 * no real de-duplication benefit. This module covers the ONE dispatch path
 * that WAS genuinely duplicated: calling a resolved MCP tool.
 */
import type { McpServer } from "@/lib/mcp";
import { callMcpTool } from "@/lib/mcp";
import { buildToolRegistry, findToolDefinition } from "@/lib/toolRegistry";
import { checkToolCapability, formatCapabilityError } from "@/lib/toolCapability";
import { buildToolContext, formatToolContext } from "@/lib/toolContext";
import { attemptToolRecovery, formatRecoveryFailure } from "@/lib/toolRecovery";
import { checkToolSecurity, formatSecurityBlock } from "@/lib/toolSecurity";
import { classifyResearchCall, formatResearchNote } from "@/lib/toolResearch";
import { verifyToolResult, formatVerificationFailure } from "@/lib/toolVerification";
import { withToolMetrics } from "@/lib/toolMetrics";
import { checkToolPermission, formatPermissionBlock } from "@/lib/toolPermissions";
import { runInToolSandbox } from "@/lib/toolSandbox";
import { recordToolAuditEntry } from "@/lib/toolAuditLog";
import { classifyCloudOrDeploymentCall, formatCloudDeploymentNote } from "@/lib/cloudDeploymentToolIntelligence";
import { classifyCliCommand, formatCliClassification } from "@/lib/cliIntelligence";
import { formatServerHealth } from "@/lib/toolHealth";
import { runResearchPipeline } from "@/lib/researchRuntime";
import { dispatchMultiSourceResearch } from "@/lib/researchDispatch";
import { startResearchSession, checkpointResearchRound, resolveResearchSessionStatus, getResearchSession, formatResearchSession } from "@/lib/researchSession";
import { extractCitations } from "@/lib/citationEngine";
import { rankSourceCredibility } from "@/lib/sourceCredibility";
import { aggregateEvidence } from "@/lib/evidenceAggregation";
import { detectContradictions } from "@/lib/contradictionDetection";
import { toolSuccess, toolFailure, type ToolResult } from "@/lib/toolTypes";

/**
 * The one real MCP dispatch path both of web's tool-round loops now call:
 * checks the resolved tool's declared capability (Section 8) before
 * calling, then calls it for real.
 */
export async function runMcpToolCall(server: McpServer, toolName: string, args: Record<string, unknown>, allServers?: McpServer[], projectId?: string): Promise<ToolResult> {
  const securityCheck = checkToolSecurity(args);
  if (!securityCheck.safe) return toolFailure(formatSecurityBlock(`${server.name}.${toolName}`, securityCheck).replace("Tool error: ", ""));
  const permissionCheck = checkToolPermission(args);
  if (!permissionCheck.allowed) return toolFailure(formatPermissionBlock(`${server.name}.${toolName}`, permissionCheck).replace("Tool error: ", ""));
  const definition = findToolDefinition(buildToolRegistry([server]), `${server.name}.${toolName}`);
  if (definition) {
    const capabilityCheck = checkToolCapability(definition, args);
    if (!capabilityCheck.valid) return toolFailure(formatCapabilityError(definition, capabilityCheck).replace("Tool error: ", ""));
  }
  const toolContextLine = formatToolContext(buildToolContext({ kind: `${server.name}.${toolName}`, args, projectSummary: `MCP server ${server.name}` }));
  const recovery = await attemptToolRecovery(
    () => runInToolSandbox(`${server.name}.${toolName}`, () => withToolMetrics(`${server.name}.${toolName}`, () => callMcpTool(server, toolName, args))),
    { maxAttempts: 2 },
  );
  if (!recovery.ok) {
    recordToolAuditEntry({ server: server.name, tool: toolName, argsSummary: JSON.stringify(args).slice(0, 300), outcome: "failure", detail: recovery.lastError ?? "unknown error" });
    return toolFailure(formatRecoveryFailure(`${server.name}.${toolName}`, recovery));
  }
  const verdict = verifyToolResult(recovery.value as string);
  if (!verdict.plausible) {
    recordToolAuditEntry({ server: server.name, tool: toolName, argsSummary: JSON.stringify(args).slice(0, 300), outcome: "failure", detail: verdict.reason ?? "failed verification" });
    return toolFailure(formatVerificationFailure(`${server.name}.${toolName}`, verdict));
  }
  const research = classifyResearchCall(server.name, toolName);
  const researchNote = formatResearchNote(research, server.name, toolName);
  let researchPipelineNote = "";
  let parallelNote = "";
  let sessionNote = "";
  if (research.isResearch) {
    researchPipelineNote = await runResearchPipeline({ query: JSON.stringify(args), rawOutput: String(recovery.value) });
    // Section 4 — live multi-source trigger: fires additional connected,
    // matching research servers concurrently, real Promise.all, never a guess.
    parallelNote = await dispatchMultiSourceResearch(allServers ?? [server], server.name, toolName, args, String(recovery.value));
    // Sections 28-30 — durable session/checkpoint/approval, now wired into
    // the one real dispatch path instead of sitting unused.
    if (projectId) {
      try {
        const session = await startResearchSession(projectId, JSON.stringify(args).slice(0, 200));
        await checkpointResearchRound(projectId, session.id, `${server.name}.${toolName}`, researchPipelineNote);
        const citations = extractCitations(String(recovery.value));
        const ranked = rankSourceCredibility(citations);
        const evidence = aggregateEvidence(ranked);
        const contradiction = detectContradictions({ output: String(recovery.value) });
        await resolveResearchSessionStatus(projectId, session.id, contradiction.found, evidence.length);
        sessionNote = formatResearchSession(await getResearchSession(projectId, session.id));
      } catch {
        // best-effort — a session-tracking failure must never block the real research answer
      }
    }
  }
  const cloudDeploymentClass = classifyCloudOrDeploymentCall(server.name, toolName);
  const cloudDeploymentNote = formatCloudDeploymentNote(cloudDeploymentClass, server.name, toolName);
  const cliArg = typeof args.command === "string" ? (args.command as string) : undefined;
  const cliNote = cliArg ? formatCliClassification(cliArg) : null;
  recordToolAuditEntry({ server: server.name, tool: toolName, argsSummary: JSON.stringify(args).slice(0, 300), outcome: "success", detail: "call succeeded" });
  const healthNote = formatServerHealth(`${server.name}.${toolName}`);
  const extraNotes = [researchNote, researchPipelineNote, parallelNote, sessionNote, cloudDeploymentNote, cliNote, healthNote].filter(Boolean).map((n) => `\n${n}`).join("");
  return toolSuccess(`${recovery.value}\n${toolContextLine}${extraNotes}`);
}
