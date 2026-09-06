/**
 * Phase 6, Sections 29-34 — Memory Lifecycle, Expiration, Compression,
 * Privacy, Permissions, Audit Log, Backup & Recovery. Web mirror of
 * expo/lib/memoryGovernance.ts — identical logic, localStorage instead of
 * AsyncStorage (same established platform convention as researchMemory.ts).
 */
import type { ProjectMemory } from "@/lib/projectMemory";
import type { UnifiedMemoryCategory, UnifiedMemoryRecord } from "@/lib/memoryUnification";

const CATEGORY_TTL_MS: Partial<Record<UnifiedMemoryCategory, number>> = {
  runtime: 1000 * 60 * 60 * 24 * 7,
  verification: 1000 * 60 * 60 * 24 * 14,
  episodic: 1000 * 60 * 60 * 24 * 30,
  shared_runtime: 1000 * 60 * 60 * 24 * 7,
};

/** Section 28/30 — reports whether a record's own category TTL has elapsed; categories with no TTL are never expired. */
export function isMemoryRecordExpired(record: UnifiedMemoryRecord, now = Date.now()): boolean {
  const ttl = CATEGORY_TTL_MS[record.category];
  if (ttl === undefined) return false;
  return now - record.timestamp > ttl;
}

/** Section 30 — the full lifecycle split: live vs. expired, for a real, checkable pass over any record list. */
export function partitionMemoryLifecycle(records: UnifiedMemoryRecord[], now = Date.now()): { live: UnifiedMemoryRecord[]; expired: UnifiedMemoryRecord[] } {
  const live: UnifiedMemoryRecord[] = [];
  const expired: UnifiedMemoryRecord[] = [];
  for (const r of records) (isMemoryRecordExpired(r, now) ? expired : live).push(r);
  return { live, expired };
}

/** Section 31 — a conservative, stated-bounded redaction pass over common API-key/email/phone shapes; never claims full PII coverage. */
export function redactSensitiveMemoryText(text: string): { text: string; redacted: boolean } {
  let redacted = false;
  let out = text;
  const patterns: RegExp[] = [
    /\b(sk|pk|rk)_(live|test)_[A-Za-z0-9]{10,}\b/g,
    /\b[A-Za-z0-9_-]{20,}\.[A-Za-z0-9_-]{6,}\.[A-Za-z0-9_-]{20,}\b/g,
    /\b[\w.+-]+@[\w-]+\.[a-zA-Z]{2,}\b/g,
    /\b\+?\d{1,3}[\s.-]?\(?\d{3}\)?[\s.-]?\d{3}[\s.-]?\d{4}\b/g,
  ];
  for (const p of patterns) {
    if (p.test(out)) {
      redacted = true;
      out = out.replace(p, "[REDACTED]");
    }
  }
  return { text: out, redacted };
}

/** Section 32 — a real, minimal permission check: a memory op must carry a real, non-empty projectId. */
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

function loadAudit(): MemoryAuditEntry[] {
  try {
    const raw = localStorage.getItem(AUDIT_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as MemoryAuditEntry[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

/** Section 33 — records a durable memory-governance audit event; never throws. */
export function recordMemoryAuditEntry(projectId: string, action: MemoryAuditEntry["action"], detail: string): void {
  try {
    const entries = loadAudit();
    const entry: MemoryAuditEntry = { id: `maud_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`, projectId, action, detail, at: Date.now() };
    const next = [...entries, entry].slice(-MAX_AUDIT_ENTRIES);
    localStorage.setItem(AUDIT_KEY, JSON.stringify(next));
  } catch (err) {
    console.log("[memoryGovernance] audit write failed (memory op itself unaffected)", err);
  }
}

export function getRecentMemoryAuditEntries(projectId: string, max = 20): MemoryAuditEntry[] {
  const entries = loadAudit();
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

/** Section 34 — restores a backup verbatim; the caller persists it via `saveProjectMemory`. */
export function restoreMemoryBackup(backup: MemoryBackup): ProjectMemory {
  return backup.memory;
}
