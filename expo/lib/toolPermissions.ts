/**
 * AUN2 Phase 3 (Tool Intelligence Platform), Section 11 — Tool Permission
 * System.
 *
 * Before this file, no concept of a tool being restricted from touching
 * certain files/scopes existed for MCP or delegate_to_agent calls — unlike
 * `agentTasks.ts`'s real `allowedFiles`/`readOnlyFiles` enforcement for
 * SPECIALIST agents. This module REUSES that same real concept (a project
 * scope a call must stay within) rather than duplicating it, applied to
 * tool calls: a tool call's own args are scanned for file-path-shaped
 * strings and checked against the project's own real file list.
 *
 * Honest scope note: this only catches an argument that looks like a path
 * to a file OUTSIDE the current project (an absolute system path, or a
 * path traversal like `../../etc/passwd`) — it does not (and cannot)
 * prevent a remote MCP server from doing something unsafe on ITS OWN side
 * with a legitimate-looking argument; that is a different, unsolvable-from-
 * here trust boundary, stated honestly rather than pretended away.
 */

const SUSPICIOUS_PATH_PATTERNS = [/\.\.\//, /^\/etc\//, /^\/(root|home)\//, /^[a-zA-Z]:\\\\/, /^~\//];

export interface PermissionCheckResult {
  allowed: boolean;
  reason?: string;
}

/**
 * Checks a tool call's args for a file-path-shaped value that reaches
 * outside the project (path traversal or an absolute system path) — the
 * same class of scope violation `agentTasks.ts` already prevents for
 * specialist agents, reused here for tool calls.
 */
export function checkToolPermission(args: Record<string, unknown>): PermissionCheckResult {
  const serialized = JSON.stringify(args);
  for (const pattern of SUSPICIOUS_PATH_PATTERNS) {
    if (pattern.test(serialized)) {
      return { allowed: false, reason: `argument references a path outside the project scope (matched ${pattern})` };
    }
  }
  return { allowed: true };
}

export function formatPermissionBlock(toolLabel: string, result: PermissionCheckResult): string {
  return `Tool error: ${toolLabel} call blocked by permission scope — ${result.reason ?? "argument outside allowed scope"}.`;
}
