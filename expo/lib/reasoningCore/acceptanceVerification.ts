/**
 * AUN1 Section 19 — Acceptance Verification (post-execution, checklist-driven).
 * Compilation/build success must never be conflated with task success —
 * verifies against the RequirementChecklist (Section 13) directly, not just
 * a build-passed boolean.
 * See .rork/plans/add-self-checking-reasoning-to-aun-confi_1785270276723.plan.md
 * (AUN1) section 19.
 *
 * Scope note (honest, not silently dropped): the "≤1 model call per
 * unresolved item for genuinely semantic judgment" step described in
 * section 19 is NOT wired in — everything here is the deterministic
 * diff-against-checklist pass only, same documented-gap convention as
 * critic.ts/rootCause.ts/strategy.ts.
 */
import type { RequirementChecklist, RequirementItem } from "./types";

export type AcceptanceItemStatus = "verified" | "incomplete" | "violated";

export interface AcceptanceItemResult {
  itemId: string;
  status: AcceptanceItemStatus;
  detail: string;
}

export interface AcceptanceVerdict {
  requestId: string;
  itemResults: AcceptanceItemResult[];
  unrequestedChanges: string[];
  overall: "accepted" | "partially_accepted" | "rejected";
}

const GENERIC_TOKENS = new Set([
  "add", "the", "for", "with", "and", "screen", "page", "feature", "support",
  "implement", "create", "build", "update", "fix", "new", "make", "change",
  "user", "app", "component", "flow", "module",
]);

function fileMentionsDescription(filePaths: string[], description: string): boolean {
  const tokens = description
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((t) => t.length > 3 && !GENERIC_TOKENS.has(t));
  if (tokens.length === 0) return false;
  return filePaths.some((p) => {
    const lowerPath = p.toLowerCase();
    return tokens.some((t) => lowerPath.includes(t));
  });
}

/**
 * Deterministic diff-against-checklist pass. `filesTouched` is the actual set
 * of files produced/edited during execution; `likelyProjectAreas` is Phase
 * 1's declared scope, used to detect unrequested drift the same way
 * scopeDrift already does elsewhere in the pipeline (never duplicating that
 * logic, only consuming its already-computed filesTouched result).
 */
export function verifyAcceptance(
  checklist: RequirementChecklist | null,
  filesTouched: string[],
  likelyProjectAreas: string[],
  buildPassed: boolean,
): AcceptanceVerdict {
  if (!checklist) {
    // Degraded fallback: no checklist to verify against — honestly report
    // build status only, never claim requirement-level verification happened.
    return {
      requestId: "unknown",
      itemResults: [],
      unrequestedChanges: [],
      overall: buildPassed ? "partially_accepted" : "rejected",
    };
  }

  const itemResults: AcceptanceItemResult[] = checklist.items.map((item: RequirementItem) => {
    if (item.status === "dropped") {
      return { itemId: item.id, status: "verified", detail: `Dropped (${item.droppedReason ?? "no reason recorded"}) — treated as resolved, not a gap.` };
    }
    if (item.kind === "prohibition") {
      const violated = fileMentionsDescription(filesTouched, item.description);
      return violated
        ? { itemId: item.id, status: "violated", detail: `A touched file appears related to the prohibited change: "${item.description}".` }
        : { itemId: item.id, status: "verified", detail: `No touched file relates to the prohibited change — prohibition held.` };
    }
    // deliverable or constraint: verified only if some touched file plausibly implements it.
    const implemented = fileMentionsDescription(filesTouched, item.description) || item.status === "verified";
    return implemented
      ? { itemId: item.id, status: "verified", detail: `A touched file matches this ${item.kind}: "${item.description}".` }
      : { itemId: item.id, status: "incomplete", detail: `No touched file appears to implement this ${item.kind}: "${item.description}".` };
  });

  const unrequestedChanges = filesTouched.filter((f) => {
    const inScope = likelyProjectAreas.length === 0 || likelyProjectAreas.some((area) => f.toLowerCase().includes(area.toLowerCase()));
    return !inScope;
  });

  const violated = itemResults.some((r) => r.status === "violated");
  const incomplete = itemResults.some((r) => r.status === "incomplete");

  let overall: AcceptanceVerdict["overall"];
  if (violated) {
    overall = "rejected";
  } else if (incomplete || unrequestedChanges.length > 0) {
    overall = "partially_accepted";
  } else {
    overall = "accepted";
  }

  return { requestId: checklist.requestId, itemResults, unrequestedChanges, overall };
}

/** One-line compact-view summary, never a bare boolean label. */
export function summarizeAcceptance(verdict: AcceptanceVerdict): string {
  const total = verdict.itemResults.length;
  const verified = verdict.itemResults.filter((r) => r.status === "verified").length;
  if (verdict.overall === "accepted") {
    return total > 0 ? `All ${total} requested item(s) completed.` : "No specific requirements to verify — build completed.";
  }
  const incomplete = verdict.itemResults.filter((r) => r.status === "incomplete");
  const violated = verdict.itemResults.filter((r) => r.status === "violated");
  const parts: string[] = [`${verified} of ${total} completed`];
  if (incomplete.length > 0) parts.push(`${incomplete.length} incomplete: ${incomplete.map((r) => r.detail).slice(0, 2).join("; ")}`);
  if (violated.length > 0) parts.push(`${violated.length} violated: ${violated.map((r) => r.detail).slice(0, 2).join("; ")}`);
  if (verdict.unrequestedChanges.length > 0) parts.push(`${verdict.unrequestedChanges.length} unrequested file(s) touched: ${verdict.unrequestedChanges.slice(0, 3).join(", ")}`);
  return parts.join(" — ");
}
