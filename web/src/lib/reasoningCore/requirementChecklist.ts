/**
 * AUN1 Section 13 — Requirement Checklist (single source of truth per request).
 * See .rork/plans/add-self-checking-reasoning-to-aun-confi_1785270276723.plan.md
 * (AUN1) section 13.
 */
import type { RequirementChecklist, RequirementItem, RequirementItemKind, UnderstandingResult } from "./types";

let idCounter = 0;
function makeId(prefix: string): string {
  idCounter += 1;
  return `${prefix}_${Date.now().toString(36)}_${idCounter.toString(36)}`;
}

function itemsFor(kind: RequirementItemKind, descriptions: string[]): RequirementItem[] {
  return descriptions.map((description) => ({
    id: makeId(kind),
    description,
    kind,
    status: "pending",
    droppedReason: null,
    sourcePhase: "understanding",
  }));
}

/**
 * Builds a RequirementChecklist directly from Phase 1's UnderstandingResult.
 * Every requestedDeliverables/explicitConstraints/prohibitedChanges entry
 * becomes exactly one RequirementItem — never merged, never dropped here.
 */
export function buildRequirementChecklist(requestId: string, understanding: UnderstandingResult): RequirementChecklist {
  const items: RequirementItem[] = [
    ...itemsFor("deliverable", understanding.requestedDeliverables),
    ...itemsFor("constraint", understanding.explicitConstraints),
    ...itemsFor("prohibition", understanding.prohibitedChanges),
  ];
  const now = Date.now();
  // Failure mode (AUN1 13): an empty deliverables list for a non-trivial,
  // non-clarification-needed request is flagged rather than silently proceeding.
  const emptyChecklistWarning = items.length === 0 && !understanding.requiresClarification && understanding.source === "model_extracted";
  return { requestId, items, emptyChecklistWarning, createdAt: now, updatedAt: now };
}

/** Transitions an item's status. Never removes an item — only status-transitions it (invariant enforced here, not just documented). */
export function transitionRequirementItem(
  checklist: RequirementChecklist,
  itemId: string,
  status: RequirementItem["status"],
  droppedReason?: string,
): RequirementChecklist {
  if (status === "dropped" && (!droppedReason || droppedReason.trim().length === 0)) {
    throw new Error("transitionRequirementItem: dropping a requirement item requires a non-empty droppedReason");
  }
  const items = checklist.items.map((item) =>
    item.id === itemId ? { ...item, status, droppedReason: status === "dropped" ? droppedReason ?? null : item.droppedReason } : item,
  );
  return { ...checklist, items, updatedAt: Date.now() };
}

/**
 * AUN1 Phase 3 (scenario 10) — detect, before any generation call, whether
 * the files about to be edited/read match a prohibition the user explicitly
 * stated in this same request. Deterministic keyword match against the
 * checklist's own prohibition items — never a model call, never silently
 * skipped. Returns the first matching prohibition item, or null.
 */
export function findProhibitionRisk(
  checklist: RequirementChecklist,
  candidateFilePaths: string[],
): RequirementItem | null {
  const prohibitions = checklist.items.filter((item) => item.kind === "prohibition" && item.status !== "dropped");
  if (prohibitions.length === 0 || candidateFilePaths.length === 0) return null;
  // Words that also appear in a requested deliverable describe the area the
  // user DOES want touched (fast-path extraction often reuses the same
  // sentence for both a deliverable and a prohibition), so they must never
  // trigger a false-positive prohibition hit on their own (e.g. "Change the
  // login button. Do not change anything else." must not flag app/login.tsx
  // just because "login" appears in both fields).
  const deliverableWords = new Set(
    checklist.items
      .filter((item) => item.kind === "deliverable")
      .flatMap((item) => item.description.toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length > 3)),
  );
  for (const item of prohibitions) {
    const words = item.description
      .toLowerCase()
      .split(/[^a-z0-9]+/)
      .filter((w) => w.length > 3 && !deliverableWords.has(w));
    if (words.length === 0) continue;
    const hit = candidateFilePaths.some((path) => {
      const lowerPath = path.toLowerCase();
      return words.some((w) => lowerPath.includes(w));
    });
    if (hit) return item;
  }
  return null;
}

export function checklistSummary(checklist: RequirementChecklist): string {
  if (checklist.items.length === 0) {
    return checklist.emptyChecklistWarning
      ? "⚠️ No concrete deliverables/constraints/prohibitions were extracted for this request."
      : "No itemized requirements for this request.";
  }
  const byStatus = checklist.items.reduce<Record<string, number>>((acc, it) => {
    acc[it.status] = (acc[it.status] ?? 0) + 1;
    return acc;
  }, {});
  return Object.entries(byStatus)
    .map(([status, count]) => `${count} ${status}`)
    .join(", ");
}
