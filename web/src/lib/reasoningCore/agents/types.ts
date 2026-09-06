/**
 * AUN1 Section 17 — Multi-Agent Coordination Interfaces (reserved, not all
 * implemented), web mirror. Shared types for the ReasoningAgent registry so
 * future roles (researcher, architect, security_reviewer,
 * performance_reviewer, ux_reviewer) can be added later without redesigning
 * the pipeline.
 * See .rork/plans/add-self-checking-reasoning-to-aun-confi_1785270276723.plan.md
 * (AUN1) section 17.
 */
import type { RequirementChecklist, UnderstandingResult } from "../types";

export type ReasoningAgentRole =
  | "planner"
  | "critic"
  | "researcher"
  | "architect"
  | "security_reviewer"
  | "performance_reviewer"
  | "ux_reviewer";

/** Same shape as Phase 4's CriticFinding, reused here so every agent role speaks one common finding format. */
export interface AgentFinding {
  rubric: string;
  severity: "blocking" | "warning";
  detail: string;
}

export interface ReasoningAgentInput {
  role: ReasoningAgentRole;
  understanding: UnderstandingResult;
  requirementChecklist: RequirementChecklist;
  plan: unknown;
  restrictedContext: unknown;
}

export interface ReasoningAgentOutput {
  role: ReasoningAgentRole;
  verdict: "approve" | "revise" | "reject" | "info";
  findings: AgentFinding[];
}

export type ReasoningAgentFn = (input: ReasoningAgentInput) => Promise<ReasoningAgentOutput>;

export type ReasoningAgentRegistry = Partial<Record<ReasoningAgentRole, ReasoningAgentFn>>;

export const RESERVED_UNIMPLEMENTED_ROLES: ReasoningAgentRole[] = [
  "researcher",
  "architect",
  "security_reviewer",
  "performance_reviewer",
  "ux_reviewer",
];
