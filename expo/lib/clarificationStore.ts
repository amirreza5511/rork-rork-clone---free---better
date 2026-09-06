/**
 * AUN1 Phase 5 — Persistent Clarification checkpoint storage (Expo).
 * Mirrors decisionTimeline.ts's AsyncStorage pattern exactly. A project may
 * only have ONE open checkpoint at a time — saveCheckpoint always overwrites
 * whatever was there, by design (a new clarification-worthy request replaces
 * the stale one rather than stacking).
 *
 * Failure handling (Phase 5 gap closure): every load/save/clear failure, and
 * every case of corrupted/invalid persisted data, emits a real
 * "clarification_state_error" decisionTimeline event — never silently
 * swallowed. The pipeline still degrades gracefully (never throws, never
 * fabricates a checkpoint that wasn't actually there), but the failure is
 * now real, logged evidence rather than a console-only note.
 */
import AsyncStorage from "@react-native-async-storage/async-storage";
import type { PendingCheckpoint } from "./reasoningCore/clarification";
import { recordDecision } from "./decisionTimeline";

const keyFor = (projectId: string): string => `aun.clarification.v1.${projectId}`;

async function logStateError(projectId: string, summary: string, reason: string): Promise<void> {
  try {
    await recordDecision(projectId, "clarification_state_error", summary, reason);
  } catch (err) {
    // Logging itself must never break the pipeline — this is the one place
    // we truly give up, and even then only after trying to log.
    console.log("[clarificationStore] failed to record clarification_state_error", err);
  }
}

/** Returns the open checkpoint for this project, or null if none/corrupted (never throws). */
export async function loadCheckpoint(projectId: string): Promise<PendingCheckpoint | null> {
  let raw: string | null = null;
  try {
    raw = await AsyncStorage.getItem(keyFor(projectId));
  } catch (err) {
    await logStateError(projectId, "Failed to load clarification checkpoint", `AsyncStorage.getItem threw: ${String(err)}`);
    return null;
  }
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Partial<PendingCheckpoint>;
    if (!parsed || typeof parsed.id !== "string" || typeof parsed.originalRequest !== "string" || typeof parsed.question !== "string") {
      await logStateError(projectId, "Discarded corrupted clarification checkpoint", "Persisted JSON parsed but failed shape validation (missing id/originalRequest/question) — treated as no checkpoint.");
      return null;
    }
    return parsed as PendingCheckpoint;
  } catch (err) {
    await logStateError(projectId, "Discarded corrupted clarification checkpoint", `Persisted value was not valid JSON: ${String(err)}`);
    return null;
  }
}

export async function saveCheckpoint(projectId: string, checkpoint: PendingCheckpoint): Promise<void> {
  try {
    await AsyncStorage.setItem(keyFor(projectId), JSON.stringify(checkpoint));
  } catch (err) {
    console.log("[clarificationStore] save failed (degrades gracefully)", err);
    await logStateError(projectId, "Failed to save clarification checkpoint", `AsyncStorage.setItem threw: ${String(err)}`);
  }
}

export async function clearCheckpoint(projectId: string): Promise<void> {
  try {
    await AsyncStorage.removeItem(keyFor(projectId));
  } catch (err) {
    console.log("[clarificationStore] clear failed", err);
    await logStateError(projectId, "Failed to clear clarification checkpoint", `AsyncStorage.removeItem threw: ${String(err)}`);
  }
}
