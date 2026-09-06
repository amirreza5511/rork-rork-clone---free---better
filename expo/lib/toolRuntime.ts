/**
 * AUN2 Phase 3 (Tool Intelligence Platform), Section 1 — Tool Runtime.
 * Before this file, tool dispatch logic lived inline as `runOneToolCall`
 * inside the 1600+ line `buildEngine.ts`, making it real but not a
 * standalone, independently testable module. This file extracts that exact
 * logic verbatim (same three tool kinds, same behavior, same Section 8
 * capability check added in the previous pass) into its own module that
 * returns the Section 2 `ToolResult` shape internally, with
 * `buildEngine.ts` now a thin caller that formats the result back to a
 * string for the conversation.
 */
import { callMcpTool, loadMcpServers } from "@/lib/mcp";
import { planTasks, runTask } from "@/lib/agents";
import { loadProjectIndex } from "@/lib/projectIndex";
import { searchProject, formatSearchHits } from "@/lib/projectSearch";
import { relevanceCompress } from "@/lib/compress";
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
import type { ProjectFile } from "@/lib/buildProjects";
import { recordToolDecision } from "@/lib/buildSession";

/**
 * The one real dispatch point every mobile tool call goes through. Same
 * three kinds as before extraction — search_project, call_mcp_tool,
 * delegate_to_agent — now returning a structured ToolResult instead of a
 * bare string so callers can branch on `.ok` instead of string-sniffing.
 */
export async function runToolCall(
  name: string,
  args: Record<string, unknown>,
  files?: ProjectFile[],
  projectId?: string,
): Promise<ToolResult> {
  const toolContextLine = formatToolContext(buildToolContext({ kind: name, args, projectSummary: projectId ? `project ${projectId}` : undefined }));
  if (name === "search_project") {
    const index = projectId ? await loadProjectIndex(projectId) : undefined;
    const hits = searchProject(files ?? [], index, String(args.query ?? ""));
    return toolSuccess(formatSearchHits(hits, String(args.query ?? "")));
  }
  if (name === "call_mcp_tool") {
    const servers = await loadMcpServers();
    const server = servers.find((s) => s.name === args.server || s.id === args.server);
    if (!server) return toolFailure(`no connected MCP server named "${String(args.server)}". Ask the user to connect one first.`);
    const toolName = String(args.tool ?? "");
    const toolArgs = (args.args as Record<string, unknown>) ?? {};
    const securityCheck = checkToolSecurity(toolArgs);
    if (!securityCheck.safe) return toolFailure(formatSecurityBlock(`${server.name}.${toolName}`, securityCheck).replace("Tool error: ", ""));
    const permissionCheck = checkToolPermission(toolArgs);
    if (!permissionCheck.allowed) return toolFailure(formatPermissionBlock(`${server.name}.${toolName}`, permissionCheck).replace("Tool error: ", ""));
    const definition = findToolDefinition(buildToolRegistry(servers), `${server.name}.${toolName}`);
    if (definition) {
      const capabilityCheck = checkToolCapability(definition, toolArgs);
      if (!capabilityCheck.valid) return toolFailure(formatCapabilityError(definition, capabilityCheck).replace("Tool error: ", ""));
    }
    const recovery = await attemptToolRecovery(
      () => runInToolSandbox(`${server.name}.${toolName}`, () => withToolMetrics(`${server.name}.${toolName}`, () => callMcpTool(server, toolName, toolArgs))),
      { maxAttempts: 2 },
    );
    if (!recovery.ok) {
      await recordToolAuditEntry({ server: server.name, tool: toolName, argsSummary: JSON.stringify(toolArgs).slice(0, 300), outcome: "failure", detail: recovery.lastError ?? "unknown error" });
      if (projectId) {
        void recordToolDecision(projectId, {
          tool: `${server.name}.${toolName}`,
          server: server.name,
          rejectedAlternatives: [],
          reason: "direct MCP dispatch",
          inputsSummary: JSON.stringify(toolArgs).slice(0, 200),
          outcome: "failure",
          failureReason: recovery.lastError ?? "unknown error",
          retried: recovery.attempts > 1,
          fallbackUsed: false,
        });
      }
      return toolFailure(formatRecoveryFailure(`${server.name}.${toolName}`, recovery));
    }
    const verdict = verifyToolResult(recovery.value as string);
    if (!verdict.plausible) {
      await recordToolAuditEntry({ server: server.name, tool: toolName, argsSummary: JSON.stringify(toolArgs).slice(0, 300), outcome: "failure", detail: verdict.reason ?? "failed verification" });
      return toolFailure(formatVerificationFailure(`${server.name}.${toolName}`, verdict));
    }
    const research = classifyResearchCall(server.name, toolName);
    const researchNote = formatResearchNote(research, server.name, toolName);
    let researchPipelineNote = "";
    let parallelNote = "";
    let sessionNote = "";
    if (research.isResearch) {
      researchPipelineNote = await runResearchPipeline({ query: JSON.stringify(toolArgs), rawOutput: String(recovery.value), projectId });
      // Section 4 — live multi-source trigger: fires additional connected,
      // matching research servers concurrently, real Promise.all, never a guess.
      parallelNote = await dispatchMultiSourceResearch(servers, server.name, toolName, toolArgs, String(recovery.value));
      // Sections 28-30 — durable session/checkpoint/approval, now wired into
      // the one real dispatch path instead of sitting unused.
      if (projectId) {
        try {
          const session = await startResearchSession(projectId, JSON.stringify(toolArgs).slice(0, 200));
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
    const cliArg = typeof toolArgs.command === "string" ? (toolArgs.command as string) : undefined;
    const cliNote = cliArg ? formatCliClassification(cliArg) : null;
    await recordToolAuditEntry({ server: server.name, tool: toolName, argsSummary: JSON.stringify(toolArgs).slice(0, 300), outcome: "success", detail: "call succeeded" });
    if (projectId) {
      void recordToolDecision(projectId, {
        tool: `${server.name}.${toolName}`,
        server: server.name,
        rejectedAlternatives: [],
        reason: research.isResearch ? "classified as research call" : "direct MCP dispatch",
        inputsSummary: JSON.stringify(toolArgs).slice(0, 200),
        outcome: "success",
        failureReason: null,
        retried: recovery.attempts > 1,
        fallbackUsed: Boolean(parallelNote),
      });
    }
    const healthNote = formatServerHealth(`${server.name}.${toolName}`);
    const extraNotes = [researchNote, researchPipelineNote, parallelNote, sessionNote, cloudDeploymentNote, cliNote, healthNote].filter(Boolean).map((n) => `\n${n}`).join("");
    return toolSuccess(`Result from ${server.name}.${toolName}:\n${relevanceCompress(recovery.value as string, `${toolName} ${JSON.stringify(toolArgs)}`, 4000)}\n${toolContextLine}${extraNotes}`);
  }
  if (name === "delegate_to_agent") {
    const request = String(args.request ?? "");
    try {
      const tasks = await planTasks(request);
      const reports = await Promise.all(tasks.map((t) => runTask(t).then((r) => `[${t.role}] ${t.objective}\n${r}`)));
      return toolSuccess(`${relevanceCompress(`Sub-agent reports:\n${reports.join("\n\n")}`, request, 6000)}\n${toolContextLine}`);
    } catch (err) {
      return toolFailure(`Delegation error: ${err instanceof Error ? err.message : String(err)}`);
    }
  }
  return toolFailure(`Unknown tool: ${name}`);
}
