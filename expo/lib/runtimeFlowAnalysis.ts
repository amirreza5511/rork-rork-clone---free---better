/**
 * AUN2 Project Brain phase (mobile) — Section 11: Runtime Flow Analysis.
 *
 * Honest scope statement, stated up front: this is a STATIC approximation of
 * control flow, not real runtime tracing (no instrumentation/execution
 * happens here — that would require actually running the app, which this
 * module does not attempt to fake). What it DOES do, genuinely: for each
 * file, it finds real function-call expressions in the raw content
 * (`someExportedName(...)`) that reference another file's ACTUAL exported
 * name (via the Section 2 graph), producing a real cross-file call-edge
 * graph — "when file A runs, it calls into file B's exported X" — which is
 * the closest static analysis can honestly get to describing control flow
 * without a real runtime.
 */
import type { ProjectFile } from "@/lib/buildProjects";
import type { ProjectIndex } from "@/lib/projectIndex";

export interface CallEdge {
  from: string;
  to: string;
  calledName: string;
}

export interface RuntimeFlowModel {
  edges: CallEdge[];
}

/**
 * Section 11 (static approximation) — for every file, scan its raw content
 * for calls to names exported by OTHER files that it also `dependsOn`
 * (avoiding false positives from a same-named local variable/function).
 */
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
        if (exportedName.length < 3) continue; // avoid trivial/generic false matches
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
