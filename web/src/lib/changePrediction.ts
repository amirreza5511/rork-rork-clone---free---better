/**
 * AUN2 Project Brain phase (web mirror) — Section 13: Change Prediction.
 * See expo/lib/changePrediction.ts for the full header — logic is
 * byte-identical aside from the ProjectIndex/FeatureGroup import paths.
 */
import type { ProjectIndex } from "@/lib/projectIndex";
import type { FeatureGroup } from "@/lib/featureMapping";
import { findRippleEffects } from "@/lib/projectIndex";

export interface PredictedChange {
  path: string;
  reason: string;
  confidence: "low" | "medium";
}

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
