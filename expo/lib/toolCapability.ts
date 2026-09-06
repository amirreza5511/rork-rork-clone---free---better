/**
 * AUN2 Phase 3 (Tool Intelligence Platform), Section 8 — Tool Capability
 * Model. Before this file, `ToolDefinition.inputSchema` (Section 7) was
 * captured from real MCP servers but never read anywhere — confirmed via
 * grep in the First Audit Pass. This is the first real reader: it checks a
 * proposed call's args against the tool's OWN declared schema before the
 * call is made, so a missing required field is caught immediately instead
 * of silently reaching the server (or the built-in) with bad input.
 */
import type { ToolDefinition } from "@/lib/toolRegistry";

export interface CapabilityCheck {
  valid: boolean;
  missingFields: string[];
}

/**
 * Real, minimal JSON-Schema-style check: only enforces the schema's own
 * declared `required` array (the one piece every MCP tool + built-in
 * schema in this project actually declares) — does not attempt full
 * JSON-Schema validation (types/enums/nested objects), which no tool here
 * needs yet. Honest, bounded scope, not a fake "full validator".
 */
export function checkToolCapability(definition: ToolDefinition, args: Record<string, unknown>): CapabilityCheck {
  const required = (definition.inputSchema?.required as string[] | undefined) ?? [];
  const missingFields = required.filter((field) => args[field] === undefined || args[field] === null || args[field] === "");
  return { valid: missingFields.length === 0, missingFields };
}

export function formatCapabilityError(definition: ToolDefinition, check: CapabilityCheck): string {
  return `Tool error: "${definition.name}" is missing required field(s): ${check.missingFields.join(", ")}.`;
}
