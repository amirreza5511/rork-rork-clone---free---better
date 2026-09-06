/**
 * AUN1 Section 17 — ReasoningAgentRegistry, web mirror.
 * Populated only with real "planner" and "critic" implementations for now;
 * the five reserved roles resolve to a typed `notImplemented` stub that
 * returns `verdict: "info"` with a finding stating the role isn't active
 * yet, so orchestration code can call any role uniformly without crashing
 * before a future phase activates it.
 * See .rork/plans/add-self-checking-reasoning-to-aun-confi_1785270276723.plan.md
 * (AUN1) section 17.
 */
import type { ReasoningAgentFn, ReasoningAgentInput, ReasoningAgentOutput, ReasoningAgentRegistry, ReasoningAgentRole } from "./types";
import { RESERVED_UNIMPLEMENTED_ROLES } from "./types";

/** Real implementations are registered here by callers (e.g. aiEngine.ts registers "critic" from confidence/critic wiring). Starts empty; populated additively. */
const registry: ReasoningAgentRegistry = {};

/** Registers a real implementation for a role. Overwrites any existing entry for that role (last registration wins — used for test doubles). */
export function registerAgent(role: ReasoningAgentRole, fn: ReasoningAgentFn): void {
  registry[role] = fn;
}

function notImplementedStub(role: ReasoningAgentRole): ReasoningAgentFn {
  return async (input: ReasoningAgentInput): Promise<ReasoningAgentOutput> => ({
    role,
    verdict: "info",
    findings: [{ rubric: "role_not_active", severity: "warning", detail: `The "${role}" reasoning agent role is reserved but not implemented yet — no review was performed for this request.` }],
  });
}

/**
 * Resolves and invokes a role through the registry — orchestration code must
 * always go through this function, never import a role's implementation
 * directly, so adding a new reviewer later is a registration, not a
 * pipeline rewrite.
 */
export async function invokeAgent(input: ReasoningAgentInput): Promise<ReasoningAgentOutput> {
  const registered = registry[input.role];
  if (registered) return registered(input);
  return notImplementedStub(input.role)(input);
}

/** True only for a role that has a real, registered implementation (used by tests/diagnostics, never by the pipeline to skip a role). */
export function isImplemented(role: ReasoningAgentRole): boolean {
  return Boolean(registry[role]);
}

/** Test/diagnostics helper: clears all registrations back to empty. */
export function resetRegistry(): void {
  for (const key of Object.keys(registry) as ReasoningAgentRole[]) delete registry[key];
}

export { RESERVED_UNIMPLEMENTED_ROLES };
