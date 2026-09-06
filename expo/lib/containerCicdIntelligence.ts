/**
 * Phase 8, Sections 10-12 — Docker Intelligence, Kubernetes Intelligence,
 * CI/CD Intelligence.
 *
 * Honest scope note: real, bounded static detection of containerization/
 * orchestration/CI-CD config files actually present in the project — never
 * an execution capability (no Docker daemon, no Kubernetes cluster, no CI
 * runner exists in this environment to actually run these configs against).
 */
import type { ProjectFile } from "./buildProjects";

export interface ContainerCicdReport {
  hasDocker: boolean;
  dockerFiles: string[];
  hasKubernetes: boolean;
  k8sFiles: string[];
  hasCicd: boolean;
  cicdFiles: string[];
  cicdProvider: string | null;
}

const DOCKER_RE = /(^|\/)Dockerfile$|(^|\/)docker-compose\.ya?ml$/;
const K8S_RE = /(^|\/)k8s\/.*\.ya?ml$|(^|\/).*deployment\.ya?ml$|(^|\/).*\.k8s\.ya?ml$/;
const CICD_PATTERNS: { re: RegExp; provider: string }[] = [
  { re: /(^|\/)\.github\/workflows\/.*\.ya?ml$/, provider: "GitHub Actions" },
  { re: /(^|\/)\.gitlab-ci\.ya?ml$/, provider: "GitLab CI" },
  { re: /(^|\/)\.circleci\/config\.ya?ml$/, provider: "CircleCI" },
];

/** Sections 10-12 — real, bounded detection of container/orchestration/CI-CD config actually present. */
export function detectContainerAndCicd(files: ProjectFile[]): ContainerCicdReport {
  const dockerFiles = files.filter((f) => DOCKER_RE.test(f.path)).map((f) => f.path);
  const k8sFiles = files.filter((f) => K8S_RE.test(f.path)).map((f) => f.path);
  let cicdProvider: string | null = null;
  const cicdFiles: string[] = [];
  for (const f of files) {
    for (const p of CICD_PATTERNS) {
      if (p.re.test(f.path)) {
        cicdFiles.push(f.path);
        if (!cicdProvider) cicdProvider = p.provider;
      }
    }
  }
  return {
    hasDocker: dockerFiles.length > 0,
    dockerFiles,
    hasKubernetes: k8sFiles.length > 0,
    k8sFiles,
    hasCicd: cicdFiles.length > 0,
    cicdFiles,
    cicdProvider,
  };
}

export function formatContainerCicdReport(report: ContainerCicdReport): string {
  if (!report.hasDocker && !report.hasKubernetes && !report.hasCicd) return "";
  const lines = ["Container/CI-CD intelligence (static config detection, no execution capability):"];
  if (report.hasDocker) lines.push(`- Docker: ${report.dockerFiles.join(", ")}`);
  if (report.hasKubernetes) lines.push(`- Kubernetes: ${report.k8sFiles.join(", ")}`);
  if (report.hasCicd) lines.push(`- CI/CD (${report.cicdProvider}): ${report.cicdFiles.join(", ")}`);
  return lines.join("\n");
}
