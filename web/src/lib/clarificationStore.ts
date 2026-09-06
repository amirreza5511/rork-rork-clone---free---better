/**
 * AUN1 Phase 5 — Persistent Clarification checkpoint storage (web).
 * Mirrors decisionTimeline.ts's localStorage pattern exactly. A project may
 * only have ONE open checkpoint at a time — saveCheckpoint always overwrites
 * whatever was there, by design.
 *
 * Failure handling (Phase 5 gap closure): every load/save/clear failure, and
 * every case of corrupted/invalid persisted data, emits a real
 * "clarification_state_error" decisionTimeline event — never silently
 * swallowed. The pipeline still degrades gracefully (never throws, never
 * fabricates a checkpoint that wasn't actually there).
 */
import type { PendingCheckpoint } from "./reasoningCore/clarification";
import { recordDecision } from "./decisionTimeline";

const keyFor = (projectId: string): string => `aun.clarification.v1.${projectId}`;

function logStateError(projectId: string, summary: string, reason: string): void {
  try {
    recordDecision(projectId, "clarification_state_error", summary, reason);
  } catch (err) {
    console.log("[clarificationStore] failed to record clarification_state_error", err);
  }
}

/** Returns the open checkpoint for this project, or null if none/corrupted (never throws). */
export function loadCheckpoint(projectId: string): PendingCheckpoint | null {
  let raw: string | null = null;
  try {
    raw = localStorage.getItem(keyFor(projectId));
  } catch (err) {
    logStateError(projectId, "Failed to load clarification checkpoint", `localStorage.getItem threw: ${String(err)}`);
    return null;
  }
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Partial<PendingCheckpoint>;
    if (!parsed || typeof parsed.id !== "string" || typeof parsed.originalRequest !== "string" || typeof parsed.question !== "string") {
      logStateError(projectId, "Discarded corrupted clarification checkpoint", "Persisted JSON parsed but failed shape validation (missing id/originalRequest/question) — treated as no checkpoint.");
      return null;
    }
    return parsed as PendingCheckpoint;
  } catch (err) {
    logStateError(projectId, "Discarded corrupted clarification checkpoint", `Persisted value was not valid JSON: ${String(err)}`);
    return null;
  }
}

export function saveCheckpoint(projectId: string, checkpoint: PendingCheckpoint): void {
  try {
    localStorage.setItem(keyFor(projectId), JSON.stringify(checkpoint));
  } catch (err) {
    logStateError(projectId, "Failed to save clarification checkpoint", `localStorage.setItem threw: ${String(err)}`);
  }
}

export function clearCheckpoint(projectId: string): void {
  try {
    localStorage.removeItem(keyFor(projectId));
  } catch (err) {
    logStateError(projectId, "Failed to clear clarification checkpoint", `localStorage.removeItem threw: ${String(err)}`);
  }
}
