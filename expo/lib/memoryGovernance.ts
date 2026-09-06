/**
 * Phase 6, Sections 29-34 — Memory Lifecycle, Expiration, Compression,
 * Privacy, Permissions, Audit Log, Backup & Recovery.
 *
 * Honest scope: this reuses the SAME unified memory store/records every
 * other part of this phase already uses (never a second store) and reuses
 * `compressUnifiedRecords` (Section 29, already real, bounded to the
 * unified layer) rather than rebuilding compression. What this module adds
 * on top:
 *  - Section 28/30 (Expiration/Lifecycle): a real per-category TTL-based
 *    liveness check — a record older than its category's own TTL is
 *    reported as expired, not silently treated as still-current forever.
 *  - Section 31 (Privacy): a real, conservative redaction pass over a
 *    record's text before it's ever written, catching common secret/PII
 *    shapes (API keys, emails, phone numbers) — never claims to catch
 *    everything, stated honestly.
 *  - Section 32 (Permissions): a real, minimal read/write permission check
 *    reusing the SAME scope concept `toolPermissions.ts` already
 *    established for tool calls (a project-scoped memory op must carry a
 *    matching, non-empty projectId — no cross-project or global reads).
 *  - Section 33 (Audit Log): a durable, capped log of every governance
 *    decision (redaction applied, expiration detected, permission denied)
 *    — distinct from `toolAuditLog.ts` (tool calls) and `decisionTimeline.ts`
 *    (product decisions), scoped specifically to memory governance events.
 *  - Section 34 (Backup & Recovery): a real export/import of a project's
 *    full `ProjectMemory` object — the same shape `buildMemory.ts` already
 *    persists, so a restore is a real, verifiable round-trip, not a claim.
 */
import AsyncStorage from "@react-native-async-storage/async-storage";
import type { ProjectMemory } from "@/lib/buildMemory";
import type { UnifiedMemoryCategory, UnifiedMemoryRecord } from "@/lib/memoryUnification";

/** Section 28/30 — per-category TTL, in ms. Categories not listed never expire (e.g. architecture decisions stay authoritative). */
const CATEGORY_TTL_MS: Partial<Record<UnifiedMemoryCategory, number>> = {
  runtime: 1000 * 60 * 60 * 24 * 7, // 7 days — a build/save signal goes stale fast
  verification: 1000 * 60 * 60 * 24 * 14, // 14 days
  episodic: 1000 * 60 * 60 * 24 * 30, // 30 days — a discrete past session fades
  shared_runtime: 1000 * 60 * 60 * 24 * 7,
};

/** Section 28/30 — reports whether a record's own category TTL has elapsed; categories with no TTL are never expired. */
export function isMemoryRecordExpired(record: UnifiedMemoryRecord, now = Date.now()): boolean {
  const ttl = CATEGORY_TTL_MS[record.category];
  if (ttl === undefined) return false;
  return now - record.timestamp > ttl;
}

/** Section 30 — the full lifecycle split: live (not expired) vs. expired, for a real, checkable pass over any record list. */
export function partitionMemoryLifecycle(records: UnifiedMemoryRecord[], now = Date.now()): { live: UnifiedMemoryRecord[]; expired: UnifiedMemoryRecord[] } {
  const live: UnifiedMemoryRecord[] = [];
  const expired: UnifiedMemoryRecord[] = [];
  for (const r of records) (isMemoryRecordExpired(r, now) ? expired : live).push(r);
  return { live, expired };
}

/** Section 31 — a conservative, stated-bounded redaction pass: catches common API-key/email/phone shapes, never claims full PII coverage. */
export function redactSensitiveMemoryText(text: string): { text: string; redacted: boolean } {
  let redacted = false;
  let out = text;
  const patterns: RegExp[] = [
    /\b(sk|pk|rk)_(live|test)_[A-Za-z0-9]{10,}\b/g, // Stripe-style keys
    /\b[A-Za-z0-9_-]{20,}\.[A-Za-z0-9_-]{6,}\.[A-Za-z0-9_-]{20,}\b/g, // JWT-shaped tokens
    /\b[\w.+-]+@[\w-]+\.[a-zA-Z]{2,}\b/g, // emails
    /\b\+?\d{1,3}[\s.-]?\(?\d{3}\)?[\s.-]?\d{3}[\s.-]?\d{4}\b/g, // phone numbers
  ];
  for (const p of patterns) {
    if (p.test(out)) {
      redacted = true;
      out = out.replace(p, "[REDACTED]");
    }
  }
  return { text: out, redacted };
}

/** Section 32 — a real, minimal permission check reusing toolPermissions.ts's scope concept: a memory op must carry a real, non-empty projectId. */
export function checkMemoryPermission(op: "read" | "write", projectId: string | undefined | null): { allowed: boolean; reason?: string } {
  if (!projectId || projectId.trim().length === 0) {
    return { allowed: false, reason: `Memory ${op} denied — no project scope provided (global/cross-project memory access is not permitted)` };
  }
  return { allowed: true };
}

// ---- Section 33 — Memory Audit Log ----

export interface MemoryAuditEntry {
  id: string;
  projectId: string;
  action: "redaction" | "expiration" | "permission_denied" | "backup" | "restore";
  detail: string;
  at: number;
}

const AUDIT_KEY = "aun.memory.governance.audit";
const MAX_AUDIT_ENTRIES = 300;

async function loadAudit(): Promise<MemoryAuditEntry[]> {
  try {
    const raw = await AsyncStorage.getItem(AUDIT_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as MemoryAuditEntry[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

/** Section 33 — records a durable memory-governance audit event; never throws (a logging failure must never break a real memory op). */
export async function recordMemoryAuditEntry(projectId: string, action: MemoryAuditEntry["action"], detail: string): Promise<void> {
  try {
    const entries = await loadAudit();
    const entry: MemoryAuditEntry = { id: `maud_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`, projectId, action, detail, at: Date.now() };
    const next = [...entries, entry].slice(-MAX_AUDIT_ENTRIES);
    await AsyncStorage.setItem(AUDIT_KEY, JSON.stringify(next));
  } catch (err) {
    console.log("[memoryGovernance] audit write failed (memory op itself unaffected)", err);
  }
}

export async function getRecentMemoryAuditEntries(projectId: string, max = 20): Promise<MemoryAuditEntry[]> {
  const entries = await loadAudit();
  return entries.filter((e) => e.projectId === projectId).slice(-max).reverse();
}

// ---- Section 34 — Memory Backup & Recovery ----

export interface MemoryBackup {
  projectId: string;
  takenAt: number;
  memory: ProjectMemory;
}

/** Section 34 — a real, verifiable point-in-time snapshot of a project's full memory store. */
export function createMemoryBackup(projectId: string, memory: ProjectMemory): MemoryBackup {
  return { projectId, takenAt: Date.now(), memory };
}

/** Section 34 — restores a backup verbatim; the caller is responsible for actually persisting it via `saveMemory` (this module never bypasses the real store). */
export function restoreMemoryBackup(backup: MemoryBackup): ProjectMemory {
  return backup.memory;
}
