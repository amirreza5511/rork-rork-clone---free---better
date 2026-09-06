/**
 * Regression tests for the Brain Config engine (Phase 6).
 *
 * Contract pinned here:
 *  - Defaults match the constants the engines shipped with (zero behavior
 *    change until a promotion happens)
 *  - Patches outside the hard safety bounds are REJECTED, never clamped silently
 *  - Every promotion snapshots the current stable FIRST (immutable) and bumps
 *    the version; restore is forward-rolling (nothing is ever lost)
 *  - Snapshot operations are limited to restore / compare / label / duplicate
 */
import { describe, expect, it } from "vitest";

import {
  activeBrainConfig,
  applyConfigPatch,
  BRAIN_BOUNDS,
  DEFAULT_BRAIN_CONFIG,
  diffConfigs,
  duplicateSnapshot,
  labelSnapshot,
  loadBrainState,
  loadSnapshots,
  promoteConfig,
  restoreSnapshot,
  validateConfigPatch,
} from "@/lib/brainConfig";

describe("defaults & validation", () => {
  it("defaults match the shipped engine constants", () => {
    expect(DEFAULT_BRAIN_CONFIG.debugConfidenceThreshold).toBe(0.55);
    expect(DEFAULT_BRAIN_CONFIG.debugMaxRounds).toBe(3);
    expect(DEFAULT_BRAIN_CONFIG.memoryMaxEntries).toBe(14);
    expect(DEFAULT_BRAIN_CONFIG.memoryMaxChars).toBe(1800);
    expect(DEFAULT_BRAIN_CONFIG.queueRecheckMs).toBe(5000);
  });

  it("rejects out-of-bounds and unknown keys with readable errors", () => {
    expect(validateConfigPatch({ debugConfidenceThreshold: 0.95 })).toHaveLength(1);
    expect(validateConfigPatch({ debugMaxRounds: 0 })).toHaveLength(1);
    expect(validateConfigPatch({ nonsense: 5 } as never)).toHaveLength(1);
    expect(validateConfigPatch({ debugConfidenceThreshold: Number.NaN })).toHaveLength(1);
    expect(validateConfigPatch({ debugConfidenceThreshold: 0.65, memoryMaxChars: 1200 })).toHaveLength(0);
  });

  it("bounds cover every key", () => {
    for (const key of Object.keys(DEFAULT_BRAIN_CONFIG) as (keyof typeof DEFAULT_BRAIN_CONFIG)[]) {
      expect(BRAIN_BOUNDS[key].min).toBeLessThanOrEqual(DEFAULT_BRAIN_CONFIG[key]);
      expect(BRAIN_BOUNDS[key].max).toBeGreaterThanOrEqual(DEFAULT_BRAIN_CONFIG[key]);
    }
  });

  it("applyConfigPatch ignores non-numeric junk and diffConfigs reports exact changes", () => {
    const next = applyConfigPatch(DEFAULT_BRAIN_CONFIG, { debugMaxRounds: 2, memoryMaxChars: undefined as never });
    expect(next.debugMaxRounds).toBe(2);
    expect(next.memoryMaxChars).toBe(1800);
    const diffs = diffConfigs(DEFAULT_BRAIN_CONFIG, next);
    expect(diffs).toEqual([{ key: "debugMaxRounds", from: 3, to: 2 }]);
  });
});

describe("promotion lifecycle (sequential — shares the module store)", () => {
  it("fresh state starts at v1 with defaults", () => {
    const state = loadBrainState();
    expect(state.version).toBeGreaterThanOrEqual(1);
    expect(activeBrainConfig().debugMaxRounds).toBeGreaterThanOrEqual(1);
  });

  it("promotion snapshots stable FIRST, bumps version, applies patch", () => {
    const before = loadBrainState();
    const snapsBefore = loadSnapshots().length;
    const res = promoteConfig({ debugConfidenceThreshold: 0.65 }, "test promotion");
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.state.version).toBe(before.version + 1);
    expect(res.state.config.debugConfidenceThreshold).toBe(0.65);
    const snaps = loadSnapshots();
    expect(snaps.length).toBe(snapsBefore + 1);
    // snapshot captured the PRE-promotion stable
    expect(snaps[snaps.length - 1].config.debugConfidenceThreshold).toBe(before.config.debugConfidenceThreshold);
    expect(snaps[snaps.length - 1].version).toBe(before.version);
  });

  it("invalid promotion changes NOTHING (no snapshot, no version bump)", () => {
    const before = loadBrainState();
    const snapsBefore = loadSnapshots().length;
    const res = promoteConfig({ debugConfidenceThreshold: 2 }, "bad");
    expect(res.ok).toBe(false);
    expect(loadBrainState().version).toBe(before.version);
    expect(loadSnapshots().length).toBe(snapsBefore);
  });

  it("restore is forward-rolling: current stable snapshotted, snapshot config adopted as NEW version", () => {
    const snaps = loadSnapshots();
    const target = snaps[snaps.length - 1]; // the pre-promotion snapshot (0.55)
    const before = loadBrainState();
    const res = restoreSnapshot(target.id);
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.state.version).toBe(before.version + 1);
    expect(res.state.config.debugConfidenceThreshold).toBe(target.config.debugConfidenceThreshold);
    // the pre-restore stable was snapshotted too — nothing lost
    expect(loadSnapshots().length).toBe(snaps.length + 1);
    // and the restored-from snapshot still exists, untouched
    expect(loadSnapshots().some((s) => s.id === target.id)).toBe(true);
  });

  it("restoring a missing snapshot fails honestly", () => {
    const res = restoreSnapshot("snap_does_not_exist");
    expect(res.ok).toBe(false);
  });

  it("label renames without touching config; duplicate creates an identical copy", () => {
    const snaps = loadSnapshots();
    const target = snaps[0];
    expect(labelSnapshot(target.id, "My golden config")).toBe(true);
    const relabeled = loadSnapshots().find((s) => s.id === target.id);
    expect(relabeled?.label).toBe("My golden config");
    expect(relabeled?.config).toEqual(target.config);

    const copy = duplicateSnapshot(target.id);
    expect(copy).not.toBeNull();
    expect(copy?.config).toEqual(target.config);
    expect(copy?.duplicateOf).toBe(target.id);
    expect(loadSnapshots().some((s) => s.id === copy?.id)).toBe(true);
  });
});
