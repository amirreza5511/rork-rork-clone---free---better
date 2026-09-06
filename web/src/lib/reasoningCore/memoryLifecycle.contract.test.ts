/**
 * AUN1 Section 30 — Memory Lifecycle contract test.
 */
import { describe, test, expect } from "bun:test";
import { createEmptyLifecycleState, runLifecyclePass, isExcludedFromDefaultRetrieval } from "./memoryLifecycle";
import type { MemoryEntry } from "@/lib/buildMemory";

function entry(id: string, text: string, createdAt: number, section: MemoryEntry["section"] = "features"): MemoryEntry {
  return { id, text, createdAt, section };
}

describe("Section 30 — Memory Lifecycle", () => {
  test("two highly similar entries about the same feature are merged", () => {
    const now = Date.now();
    const entries = [
      entry("a", "the login screen uses email and password fields", now),
      entry("b", "login screen uses email and password input fields", now),
    ];
    const { decisions, state } = runLifecyclePass(entries, createEmptyLifecycleState(), new Set(), new Set(), { a: "auth", b: "auth" }, now);
    expect(decisions.some((d) => d.action === "merge")).toBe(true);
    expect(state.mergedIds["b"]).toBe("a");
  });

  test("an entry belonging to a feature stale for over the archive window archives, not deletes", () => {
    const now = Date.now();
    const entries = [entry("c", "the old checkout flow works this way", now - 10 * 24 * 3600_000)];
    const { decisions, state } = runLifecyclePass(entries, createEmptyLifecycleState(), new Set(["checkout"]), new Set(), { c: "checkout" }, now);
    expect(decisions[0].action).toBe("archive");
    expect(state.archivedIds).toEqual(["c"]);
    expect(state.deletedIds).toEqual([]);
  });

  test("an entry contradicted by current code is NOT deleted on the first conflict (grace window)", () => {
    const now = Date.now();
    const entries = [entry("d", "the API returns a string", now)];
    const { decisions, state } = runLifecyclePass(entries, createEmptyLifecycleState(), new Set(), new Set(["d"]), {}, now);
    expect(decisions.length).toBe(0);
    expect(state.deletedIds).toEqual([]);
    expect(state.contradictionStrikes["d"]).toBe(1);
  });

  test("an entry contradicted for 3 consecutive passes is deleted", () => {
    const now = Date.now();
    const entries = [entry("e", "the API returns a string", now)];
    let state = createEmptyLifecycleState();
    let decisions;
    for (let i = 0; i < 3; i++) {
      ({ decisions, state } = runLifecyclePass(entries, state, new Set(), new Set(["e"]), {}, now));
    }
    expect(state.deletedIds).toEqual(["e"]);
    expect(decisions!.some((d) => d.action === "delete")).toBe(true);
  });

  test("a re-confirmed (no longer contradicted) entry resets its strike count rather than accumulating toward deletion", () => {
    const now = Date.now();
    const entries = [entry("f", "some fact", now)];
    let state = createEmptyLifecycleState();
    ({ state } = runLifecyclePass(entries, state, new Set(), new Set(["f"]), {}, now));
    expect(state.contradictionStrikes["f"]).toBe(1);
    ({ state } = runLifecyclePass(entries, state, new Set(), new Set(), {}, now));
    expect(state.contradictionStrikes["f"]).toBe(0);
  });

  test("a session-scoped 'rejected' entry past its 24h window expires", () => {
    const now = Date.now();
    const entries = [entry("g", "a one-off clarification answer", now - 25 * 3600_000, "rejected")];
    const { decisions, state } = runLifecyclePass(entries, createEmptyLifecycleState(), new Set(), new Set(), {}, now);
    expect(decisions[0].action).toBe("expire");
    expect(state.deletedIds).toContain("g");
  });

  test("entries already handled in a prior pass are never re-processed", () => {
    const now = Date.now();
    const entries = [entry("h", "already archived thing", now)];
    const priorState = { ...createEmptyLifecycleState(), archivedIds: ["h"] };
    const { decisions } = runLifecyclePass(entries, priorState, new Set(["feat"]), new Set(), { h: "feat" }, now);
    expect(decisions.length).toBe(0);
  });

  test("isExcludedFromDefaultRetrieval correctly reports archived/deleted/merged-away entries, and normal entries are not excluded", () => {
    const state = { archivedIds: ["x"], deletedIds: ["y"], mergedIds: { z: "x" }, contradictionStrikes: {} };
    expect(isExcludedFromDefaultRetrieval("x", state)).toBe(true);
    expect(isExcludedFromDefaultRetrieval("y", state)).toBe(true);
    expect(isExcludedFromDefaultRetrieval("z", state)).toBe(true);
    expect(isExcludedFromDefaultRetrieval("w", state)).toBe(false);
  });

  test("no unintended entry loss: entries with no trigger at all are never touched", () => {
    const now = Date.now();
    const entries = [entry("i", "a perfectly normal recent entry", now)];
    const { decisions, state } = runLifecyclePass(entries, createEmptyLifecycleState(), new Set(), new Set(), {}, now);
    expect(decisions.length).toBe(0);
    expect(state.archivedIds).toEqual([]);
    expect(state.deletedIds).toEqual([]);
  });
});
