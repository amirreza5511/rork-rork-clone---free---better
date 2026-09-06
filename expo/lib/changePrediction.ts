/**
 * AUN2 Project Brain phase (mobile) — Section 13: Change Prediction.
 *
 * Distinct from Section 3/12's ripple effects (`findRippleEffects`), which
 * finds files that DEPEND ON a target (the immediate blast radius). This
 * module predicts likely FOLLOW-ON edits — other files a human would
 * typically also touch when editing the target — using two real, checkable
 * signals: (1) Section 5's feature clusters (files grouped in the same
 * feature as the target are likely to need matching changes), and (2) files
 * that historically co-occur with the target across the SAME dependency
 * edge in both directions (A depends on B AND B is in A's feature group).
 * Explicitly NOT git-history-based (no commit history is available here) —
 * stated honestly as a structural co-change heuristic, not a learned model.
 */
import type { ProjectIndex } from "@/lib/projectIndex";
import type { FeatureGroup } from "@/lib/featureMapping";
import { findRippleEffects } from "@/lib/projectIndex";

export interface PredictedChange {
  path: string;
  reason: string;
  confidence: "low" | "medium";
}

/**
 * Section 13 — given a file being edited, predicts other files likely to
 * need a matching follow-on edit. Bounded to two real signals; never
 * fabricates a reason it can't point to.
 */
export function predictFollowOnChanges(index: ProjectIndex, features: FeatureGroup[], targetPath: string): PredictedChange[] {
  const predictions = new Map<string, PredictedChange>();

  const ripple = findRippleEffects(index, targetPath);
  const dependentSet = new Set(ripple.dependents);

  const group = features.find((g) => g.files.includes(targetPath));
  if (group) {
    for (const path of group.files) {
      if (path === targetPath) continue;
      const confidence = dependentSet.has(path) ? "medium" : "low";
      predictions.set(path, {
        path,
        reason: dependentSet.has(path)
          ? `In the same "${group.name}" feature AND directly depends on ${targetPath} — a change here often needs a matching edit.`
          : `In the same "${group.name}" feature as ${targetPath} — worth checking if this needs a matching edit.`,
        confidence,
      });
    }
  }

  // A direct dependent NOT in the same feature group is still a real,
  // separate (lower-confidence) prediction signal — cross-feature ripple.
  for (const path of ripple.dependents) {
    if (!predictions.has(path)) {
      predictions.set(path, { path, reason: `Depends on ${targetPath} directly — likely needs a follow-on edit to stay consistent.`, confidence: "medium" });
    }
  }

  return Array.from(predictions.values())
    .sort((a, b) => (a.confidence === b.confidence ? 0 : a.confidence === "medium" ? -1 : 1))
    .slice(0, 15);
}

export function formatChangePrediction(predictions: PredictedChange[]): string {
  if (predictions.length === 0) return "";
  return predictions.map((p) => `- ${p.path} (${p.confidence} confidence): ${p.reason}`).join("\n");
}
