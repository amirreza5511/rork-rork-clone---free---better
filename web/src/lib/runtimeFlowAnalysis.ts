/**
 * AUN2 Project Brain phase (web mirror) — Section 11: Runtime Flow Analysis
 * (static approximation). See expo/lib/runtimeFlowAnalysis.ts for the full
 * header — logic is byte-identical aside from import paths.
 */
import type { ProjectFile } from "@/lib/types";
import type { ProjectIndex } from "@/lib/projectIndex";

export interface CallEdge {
  from: string;
  to: string;
  calledName: string;
}

export interface RuntimeFlowModel {
  edges: CallEdge[];
}

export function buildRuntimeFlowModel(files: ProjectFile[], index: ProjectIndex): RuntimeFlowModel {
  const edges: CallEdge[] = [];
  const byPath = new Map(files.map((f) => [f.path, f.content] as const));

  for (const entry of Object.values(index.files)) {
    const content = byPath.get(entry.path);
    if (!content || entry.dependsOn.length === 0) continue;
    for (const depPath of entry.dependsOn) {
      const depEntry = index.files[depPath];
      if (!depEntry) continue;
      for (const exportedName of depEntry.exports) {
        if (exportedName.length < 3) continue;
        const callRe = new RegExp(`\\b${exportedName}\\s*\\(`);
        if (callRe.test(content)) {
          edges.push({ from: entry.path, to: depPath, calledName: exportedName });
        }
      }
    }
  }

  return { edges: edges.slice(0, 80) };
}

export function formatRuntimeFlowModel(model: RuntimeFlowModel): string {
  if (model.edges.length === 0) return "";
  return `(static approximation, not real runtime tracing) — real cross-file call edges found in source:\n${model.edges
    .slice(0, 30)
    .map((e) => `- ${e.from} calls ${e.calledName}() from ${e.to}`)
    .join("\n")}`;
}
