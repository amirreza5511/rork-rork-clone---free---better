/**
 * Phase 8, Section 19 — Workspace Intelligence Runtime.
 *
 * The one real orchestration function every workspace-health check goes
 * through — a thin sequencer over already-real, already-CLOSED modules
 * (Project Brain phase's `projectHealth.ts`, this phase's `todoDiscovery.ts`
 * and `environmentIntelligence.ts`), never a reimplementation. Mirrors the
 * shape of Phase 7's `runVerificationPipeline` (Section 2), the same
 * established "thin pipeline wrapper" pattern used across this project.
 */
import type { ProjectIndex } from "@/lib/projectIndex";
import type { ArchitectureModel } from "@/lib/architectureModel";
import type { ProjectFile } from "@/lib/types";
import { buildProjectHealthReport, formatProjectHealthReport, type ProjectHealthReport } from "@/lib/projectHealth";
import { discoverTodos, formatTodoFindings, type TodoFinding } from "@/lib/todoDiscovery";
import { scanEnvVarUsage, detectSecretExposure, formatEnvironmentReport, type EnvVarUsage, type SecretExposureFinding } from "@/lib/environmentIntelligence";
import { detectDeploymentProviders, type ProviderDetection } from "@/lib/providerDeploymentIntelligence";
import { detectContainerAndCicd, type ContainerCicdReport } from "@/lib/containerCicdIntelligence";

export interface WorkspaceHealthReport {
  health: ProjectHealthReport;
  todos: TodoFinding[];
  envUsage: EnvVarUsage[];
  secretFindings: SecretExposureFinding[];
  providers: ProviderDetection[];
  containerCicd: ContainerCicdReport;
}

/** Section 19 — the one real function every workspace-health scan runs through. */
export function runWorkspaceHealthScan(index: ProjectIndex, architecture: ArchitectureModel, files: ProjectFile[]): WorkspaceHealthReport {
  const health = buildProjectHealthReport(index, architecture);
  const todos = discoverTodos(files);
  const envUsage = scanEnvVarUsage(files);
  const secretFindings = detectSecretExposure(files);
  const providers = detectDeploymentProviders(files);
  const containerCicd = detectContainerAndCicd(files);
  return { health, todos, envUsage, secretFindings, providers, containerCicd };
}

export function formatWorkspaceHealthReport(report: WorkspaceHealthReport): string {
  const blocks = [
    formatProjectHealthReport(report.health),
    formatTodoFindings(report.todos),
    formatEnvironmentReport(report.envUsage, report.secretFindings),
  ].filter((b) => b.length > 0);
  return blocks.join("\n\n");
}
