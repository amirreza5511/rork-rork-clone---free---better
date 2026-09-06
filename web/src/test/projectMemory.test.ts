/**
 * Regression tests for Project Persistent Memory v1 (Phase 2).
 *
 * Contract pinned here:
 *  - Deterministic extraction (no AI): purpose on first build only, features,
 *    important files, dependencies from CDN urls, services from fetch hosts
 *  - Memory changes ONLY through the apply pipeline — a failed/cancelled build
 *    produces no facts, so memory is untouched (the gate sits next to every
 *    successful commitBuild in Workspace)
 *  - Every change is a new memory version; rollback restores a prior version
 *    as a NEW version (history never destroyed)
 *  - LOCKED entries are never silently overwritten — contradictions become
 *    pending conflicts resolved explicitly (keep/overwrite)
 *  - Duplicate facts never create duplicate entries
 *  - Entries carry source references (build id, prompt, files)
 *  - Relevance retrieval: always-relevant sections + token-overlap matches,
 *    capped — never the whole memory
 *  - Persistence survives a "reload" (save → fresh load)
 */
import { describe, expect, it } from "vitest";

import type { MemoryFact, ProjectMemory } from "@/lib/projectMemory";
import {
  addManualEntry,
  applyBuildFacts,
  emptyProjectMemory,
  extractBuildFacts,
  loadProjectMemory,
  projectMemoryBlock,
  relevantMemoryEntries,
  removeEntry,
  resolveMemoryConflict,
  rollbackMemoryTo,
  saveProjectMemory,
  toggleEntryLock,
  updateEntryText,
} from "@/lib/projectMemory";

const SRC = { buildId: "b1", prompt: "build a todo app", files: ["index.html"] };

function apply(memory: ProjectMemory, facts: MemoryFact[], buildId = "b1") {
  return applyBuildFacts(memory, facts, { ...SRC, buildId });
}

describe("deterministic extraction (no AI call)", () => {
  const APP_HTML = `<!doctype html>
<script src="https://cdn.jsdelivr.net/npm/chart.js@4.4.0/dist/chart.umd.js"></script>
<script src="https://cdn.tailwindcss.com"></script>
<script>
  async function load() {
    const res = await fetch("https://api.coingecko.com/api/v3/simple/price?ids=bitcoin");
    return res.json();
  }
</script>`;

  it("captures purpose ONLY on the first build; later prompts become features", () => {
    const first = extractBuildFacts({ prompt: "build a crypto dashboard", committedFiles: [], firstBuild: true });
    expect(first.some((f) => f.section === "purpose" && f.text === "build a crypto dashboard")).toBe(true);
    expect(first.some((f) => f.section === "features")).toBe(false);

    const later = extractBuildFacts({ prompt: "add a dark mode toggle", committedFiles: [], firstBuild: false });
    expect(later.some((f) => f.section === "purpose")).toBe(false);
    expect(later.some((f) => f.section === "features" && f.text === "add a dark mode toggle")).toBe(true);
  });

  it("extracts dependencies from CDN urls, services from fetch hosts, and committed file paths", () => {
    const facts = extractBuildFacts({
      prompt: "add a chart",
      committedFiles: [{ path: "index.html", content: APP_HTML }],
      firstBuild: false,
    });
    const by = (s: string) => facts.filter((f) => f.section === s).map((f) => f.key);
    expect(by("dependencies")).toContain("chart.js");
    expect(by("dependencies")).toContain("tailwindcss");
    expect(by("services")).toContain("api.coingecko.com");
    // the CDN host must never be misfiled as an app service
    expect(by("services")).not.toContain("cdn.jsdelivr.net");
    expect(by("files")).toContain("index.html");
  });

  it("a failed build never reaches memory: zero facts → applyBuildFacts returns the SAME object", () => {
    const memory = emptyProjectMemory("p1");
    const result = apply(memory, []);
    expect(result.memory).toBe(memory);
    expect(result.memory.version).toBe(0);
  });
});

describe("apply pipeline: dedupe, source refs, versions", () => {
  it("adds entries with full source references (build id, prompt, files)", () => {
    const { memory } = apply(emptyProjectMemory("p1"), [{ section: "features", key: "todo list", text: "Todo list with filters" }]);
    expect(memory.entries).toHaveLength(1);
    expect(memory.entries[0].source?.buildId).toBe("b1");
    expect(memory.entries[0].source?.prompt).toBe("build a todo app");
    expect(memory.entries[0].source?.files).toEqual(["index.html"]);
  });

  it("duplicate facts never create duplicate entries (same key OR same normalized text)", () => {
    const fact: MemoryFact = { section: "dependencies", key: "chart.js", text: "chart.js" };
    const once = apply(emptyProjectMemory("p1"), [fact]).memory;
    const again = apply(once, [fact], "b2");
    expect(again.memory).toBe(once); // no change → same object, no version churn
    const textDup = apply(once, [{ section: "dependencies", key: "other-key", text: "  CHART.JS " }], "b3");
    expect(textDup.memory.entries).toHaveLength(1);
  });

  it("every real change is a NEW version with the prior entries snapshotted", () => {
    const v1 = apply(emptyProjectMemory("p1"), [{ section: "features", key: "a", text: "Feature A" }]).memory;
    const v2 = apply(v1, [{ section: "features", key: "b", text: "Feature B" }], "b2").memory;
    expect(v1.version).toBe(1);
    expect(v2.version).toBe(2);
    expect(v2.history).toHaveLength(2);
    expect(v2.history[1].entries).toHaveLength(1); // snapshot BEFORE the b2 change
  });

  it("unlocked entries update in place with the new source", () => {
    const v1 = apply(emptyProjectMemory("p1"), [{ section: "services", key: "api.x.com", text: "Calls api.x.com" }]).memory;
    const v2 = apply(v1, [{ section: "services", key: "api.x.com", text: "Calls api.x.com (v2 endpoint)" }], "b2");
    expect(v2.updated).toBe(1);
    expect(v2.memory.entries[0].text).toBe("Calls api.x.com (v2 endpoint)");
    expect(v2.memory.entries[0].source?.buildId).toBe("b2");
  });
});

describe("locked entries — never silently overwritten", () => {
  function lockedMemory(): ProjectMemory {
    let m = apply(emptyProjectMemory("p1"), [{ section: "decisions", key: "storage", text: "Use localStorage for data" }]).memory;
    m = toggleEntryLock(m, m.entries[0].id);
    return m;
  }

  it("a contradicting fact becomes a pending conflict; the locked entry is untouched", () => {
    const m = lockedMemory();
    const result = apply(m, [{ section: "decisions", key: "storage", text: "Use Supabase for data" }], "b9");
    expect(result.conflicts).toBe(1);
    expect(result.memory.entries[0].text).toBe("Use localStorage for data");
    expect(result.memory.conflicts[0].incomingText).toBe("Use Supabase for data");
    expect(result.memory.conflicts[0].source.buildId).toBe("b9");
  });

  it("the same contradiction is never queued twice", () => {
    const m = lockedMemory();
    const once = apply(m, [{ section: "decisions", key: "storage", text: "Use Supabase for data" }], "b9").memory;
    const twice = apply(once, [{ section: "decisions", key: "storage", text: "Use Supabase for data" }], "b10");
    expect(twice.memory.conflicts).toHaveLength(1);
  });

  it("resolve 'keep' clears the conflict without touching the entry; 'overwrite' is the ONLY way in", () => {
    const m = lockedMemory();
    const withConflict = apply(m, [{ section: "decisions", key: "storage", text: "Use Supabase for data" }], "b9").memory;
    const kept = resolveMemoryConflict(withConflict, withConflict.conflicts[0].id, "keep");
    expect(kept.conflicts).toHaveLength(0);
    expect(kept.entries[0].text).toBe("Use localStorage for data");

    const overwritten = resolveMemoryConflict(withConflict, withConflict.conflicts[0].id, "overwrite");
    expect(overwritten.entries[0].text).toBe("Use Supabase for data");
    expect(overwritten.entries[0].locked).toBe(true); // stays locked after explicit overwrite
    expect(overwritten.conflicts).toHaveLength(0);
    expect(overwritten.version).toBe(withConflict.version + 1);
  });

  it("deleting a locked entry requires force", () => {
    const m = lockedMemory();
    expect(removeEntry(m, m.entries[0].id)).toBe(m);
    expect(removeEntry(m, m.entries[0].id, true).entries).toHaveLength(0);
  });
});

describe("versions & rollback", () => {
  it("rollback restores a prior version's entries as a NEW version — history preserved", () => {
    const v1 = apply(emptyProjectMemory("p1"), [{ section: "features", key: "a", text: "Feature A" }]).memory;
    const v2 = apply(v1, [{ section: "features", key: "b", text: "Feature B" }], "b2").memory;
    expect(v2.entries).toHaveLength(2);
    const rolled = rollbackMemoryTo(v2, 1); // snapshot taken BEFORE the b2 change
    expect(rolled.entries).toHaveLength(1);
    expect(rolled.entries[0].text).toBe("Feature A");
    expect(rolled.version).toBe(3); // rollback IS a new version
    expect(rolled.history.length).toBeGreaterThanOrEqual(3); // nothing destroyed
  });

  it("rollback to an unknown version is a no-op", () => {
    const m = apply(emptyProjectMemory("p1"), [{ section: "features", key: "a", text: "A" }]).memory;
    expect(rollbackMemoryTo(m, 99)).toBe(m);
  });
});

describe("manual panel actions", () => {
  it("addManualEntry dedupes and marks the entry user-written", () => {
    const m = addManualEntry(emptyProjectMemory("p1"), "constraints", "Never use paid APIs");
    expect(m.entries[0].auto).toBe(false);
    expect(addManualEntry(m, "constraints", "  never use PAID apis ")).toBe(m);
  });

  it("updateEntryText edits and marks the entry user-owned", () => {
    const m = apply(emptyProjectMemory("p1"), [{ section: "features", key: "a", text: "Feature A" }]).memory;
    const edited = updateEntryText(m, m.entries[0].id, "Feature A with search");
    expect(edited.entries[0].text).toBe("Feature A with search");
    expect(edited.entries[0].auto).toBe(false);
  });
});

describe("relevance retrieval — never the whole memory", () => {
  function bigMemory(): ProjectMemory {
    let m = emptyProjectMemory("p1");
    m = apply(m, [{ section: "purpose", key: "purpose", text: "A crypto dashboard" }]).memory;
    m = addManualEntry(m, "constraints", "Never use paid APIs");
    m = addManualEntry(m, "protected", "Do not touch the auth flow");
    m = apply(m, [
      { section: "features", key: "chart", text: "Price chart with chart.js" },
      { section: "features", key: "todo", text: "Todo list with filters" },
      { section: "dependencies", key: "chart.js", text: "chart.js" },
      { section: "services", key: "api.coingecko.com", text: "Calls api.coingecko.com" },
    ], "b2").memory;
    return m;
  }

  it("always includes purpose/constraints/protected; picks token-overlap matches; drops the irrelevant", () => {
    const picked = relevantMemoryEntries(bigMemory(), "make the chart bigger");
    const texts = picked.map((e) => e.text);
    expect(texts).toContain("A crypto dashboard");
    expect(texts).toContain("Never use paid APIs");
    expect(texts).toContain("Do not touch the auth flow");
    expect(texts).toContain("Price chart with chart.js");
    expect(texts).toContain("chart.js");
    expect(texts).not.toContain("Todo list with filters"); // zero overlap → not injected
  });

  it("respects the entry cap", () => {
    let m = emptyProjectMemory("p1");
    const facts: MemoryFact[] = [];
    for (let i = 0; i < 40; i++) facts.push({ section: "features", key: `feat${i}`, text: `widget feature number ${i}` });
    m = apply(m, facts).memory;
    expect(relevantMemoryEntries(m, "widget feature", 10).length).toBeLessThanOrEqual(10);
  });

  it("formats the block grouped by section with [LOCKED] markers", () => {
    let m = addManualEntry(emptyProjectMemory("p1"), "constraints", "Never use paid APIs");
    m = toggleEntryLock(m, m.entries[0].id);
    const block = projectMemoryBlock(m.entries);
    expect(block).toContain("Constraints:");
    expect(block).toContain("- Never use paid APIs [LOCKED — never violate]");
  });
});

describe("persistence — survives a reload", () => {
  it("save → fresh load round-trips entries, versions, and conflicts", () => {
    let m = apply(emptyProjectMemory("persist-test"), [{ section: "features", key: "a", text: "Feature A" }]).memory;
    m = toggleEntryLock(m, m.entries[0].id);
    m = apply(m, [{ section: "features", key: "a", text: "Feature A changed" }], "b2").memory;
    saveProjectMemory(m);
    // "reload": nothing in memory except the persisted store
    const loaded = loadProjectMemory("persist-test");
    expect(loaded.entries).toHaveLength(1);
    expect(loaded.entries[0].locked).toBe(true);
    expect(loaded.conflicts).toHaveLength(1);
    expect(loaded.version).toBe(m.version);
    expect(loaded.history.length).toBe(m.history.length);
  });

  it("an unknown project loads as honest empty memory", () => {
    const fresh = loadProjectMemory("never-seen");
    expect(fresh.entries).toHaveLength(0);
    expect(fresh.version).toBe(0);
  });
});
