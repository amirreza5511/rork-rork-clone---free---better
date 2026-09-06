/**
 * Phase 6, Sections 29-34 (Memory Governance) — contract tests.
 */
import { describe, expect, test } from "bun:test";
import {
  isMemoryRecordExpired,
  partitionMemoryLifecycle,
  redactSensitiveMemoryText,
  checkMemoryPermission,
  recordMemoryAuditEntry,
  getRecentMemoryAuditEntries,
  createMemoryBackup,
  restoreMemoryBackup,
} from "@/lib/memoryGovernance";
import type { UnifiedMemoryRecord } from "@/lib/memoryUnification";
import { mock } from "bun:test";

const storeMap = new Map<string, string>();
mock.module("@react-native-async-storage/async-storage", () => ({
  default: {
    getItem: async (k: string) => storeMap.get(k) ?? null,
    setItem: async (k: string, v: string) => { storeMap.set(k, v); },
    removeItem: async (k: string) => { storeMap.delete(k); },
  },
}));

function record(overrides: Partial<UnifiedMemoryRecord>): UnifiedMemoryRecord {
  return { id: "r1", category: "runtime", text: "hello", confidence: 0.8, source: "test", timestamp: Date.now(), ...overrides };
}

describe("memoryGovernance — lifecycle/expiration", () => {
  test("a runtime record older than its TTL is expired", () => {
    const old = record({ category: "runtime", timestamp: Date.now() - 1000 * 60 * 60 * 24 * 30 });
    expect(isMemoryRecordExpired(old)).toBe(true);
  });

  test("an architecture record never expires (no TTL configured)", () => {
    const old = record({ category: "architecture", timestamp: Date.now() - 1000 * 60 * 60 * 24 * 365 });
    expect(isMemoryRecordExpired(old)).toBe(false);
  });

  test("partitionMemoryLifecycle splits live vs expired correctly", () => {
    const fresh = record({ category: "runtime", timestamp: Date.now() });
    const stale = record({ category: "episodic", timestamp: Date.now() - 1000 * 60 * 60 * 24 * 60 });
    const { live, expired } = partitionMemoryLifecycle([fresh, stale]);
    expect(live).toEqual([fresh]);
    expect(expired).toEqual([stale]);
  });
});

describe("memoryGovernance — privacy", () => {
  test("redacts a Stripe-style secret key", () => {
    const { text, redacted } = redactSensitiveMemoryText("here is my key sk_live_abcdefghijklmnop use it");
    expect(redacted).toBe(true);
    expect(text).toContain("[REDACTED]");
    expect(text).not.toContain("sk_live_abcdefghijklmnop");
  });

  test("does not flag ordinary text", () => {
    const { redacted } = redactSensitiveMemoryText("the button should navigate to the profile screen");
    expect(redacted).toBe(false);
  });
});

describe("memoryGovernance — permissions", () => {
  test("denies a memory op with no projectId", () => {
    const result = checkMemoryPermission("read", undefined);
    expect(result.allowed).toBe(false);
  });

  test("allows a memory op with a real projectId", () => {
    const result = checkMemoryPermission("write", "proj_123");
    expect(result.allowed).toBe(true);
  });
});

describe("memoryGovernance — audit log", () => {
  test("records and retrieves a real audit entry, scoped per project", async () => {
    const projectId = `gov_${Date.now()}`;
    await recordMemoryAuditEntry(projectId, "redaction", "redacted a secret key");
    const entries = await getRecentMemoryAuditEntries(projectId);
    expect(entries.length).toBe(1);
    expect(entries[0].action).toBe("redaction");
  });
});

describe("memoryGovernance — backup & recovery", () => {
  test("createMemoryBackup/restoreMemoryBackup round-trips the real memory object verbatim", () => {
    const memory = { entries: [{ id: "1", section: "decisions" as const, text: "hi", createdAt: Date.now() }] };
    const backup = createMemoryBackup("proj_1", memory);
    const restored = restoreMemoryBackup(backup);
    expect(restored).toEqual(memory);
  });
});
