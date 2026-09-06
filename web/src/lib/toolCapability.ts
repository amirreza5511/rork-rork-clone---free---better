/**
 * AUN2 Phase 3 (Tool Intelligence Platform), Section 8 — Tool Capability
 * Model. Web mirror of expo/lib/toolCapability.ts. See that file's header
 * for the full rationale.
 */
import type { ToolDefinition } from "@/lib/toolRegistry";

export interface CapabilityCheck {
  valid: boolean;
  missingFields: string[];
}

export function checkToolCapability(definition: ToolDefinition, args: Record<string, unknown>): CapabilityCheck {
  const required = (definition.inputSchema?.required as string[] | undefined) ?? [];
  const missingFields = required.filter((field) => args[field] === undefined || args[field] === null || args[field] === "");
  return { valid: missingFields.length === 0, missingFields };
}

export function formatCapabilityError(definition: ToolDefinition, check: CapabilityCheck): string {
  return `Tool error: "${definition.name}" is missing required field(s): ${check.missingFields.join(", ")}.`;
}
