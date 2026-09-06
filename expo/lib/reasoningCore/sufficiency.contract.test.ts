/**
 * AUN1 Phase 3 — Context Sufficiency and Re-check Loop contract test.
 * Covers the 15 fixture scenarios from the plan: one or more per
 * MissingEvidenceKind, plus a conflict case, plus an already-sufficient case.
 */
import { describe, test, expect } from "bun:test";
import { checkSufficiency } from "./sufficiency";
import type { UnderstandingResult } from "./types";
import { buildGraph } from "./dependencyGraph";
import type { ProjectFile } from "@/lib/buildProjects";

function u(overrides: Partial<UnderstandingResult> = {}): UnderstandingResult {
  return {
    normalizedRequest: "add a feature",
    primaryGoal: "add a feature",
    requestedDeliverables: ["feature"],
    explicitConstraints: [],
    prohibitedChanges: [],
    affectedPlatforms: ["both"],
    likelyProjectAreas: ["orders"],
    ambiguities: [],
    assumptions: [],
    requiresClarification: false,
    clarificationQuestion: null,
    semanticIntentConfidence: 0.9,
    source: "fast_path",
    ...overrides,
  };
}

function file(path: string, content = "export function x() {}"): ProjectFile {
  return { path, content } as ProjectFile;
}

describe("Phase 3 — Context Sufficiency", () => {
  test("already-sufficient case proceeds with 0 missing", () => {
    const files = [
      file("orders/service.ts", "import { helper } from \"./helper\"; export function checkout() { return helper(); }"),
      file("orders/helper.ts", "export function helper() { return 1; }"),
      file("orders/service.test.ts"),
      file("functions/orders.ts"),
      file("web/orders/service.ts"),
      file("expo/orders/service.ts"),
    ];
    const depGraph = buildGraph(files);
    const result = checkSufficiency({
      understanding: u(),
      contextFiles: files,
      index: undefined,
      depGraph,
      memoryEntries: [],
      requireWebExpoParity: false,
      passCount: 1,
    });
    expect(result.action.type).toBe("proceed");
    expect(result.sufficient).toBe(true);
  });

  test("missing owner_file triggers expand_dependency_graph on pass 1", () => {
    const result = checkSufficiency({
      understanding: u({ likelyProjectAreas: ["billing"] }),
      contextFiles: [file("orders/service.ts")],
      index: undefined,
      depGraph: buildGraph([file("orders/service.ts")]),
      memoryEntries: [],
      requireWebExpoParity: false,
      passCount: 1,
    });
    expect(result.missing.some((m) => m.kind === "owner_file")).toBe(true);
    expect(result.action.type).toBe("expand_dependency_graph");
  });

  test("missing db_schema evidence flags the right kind", () => {
    const files = [file("orders/service.ts")];
    const result = checkSufficiency({
      understanding: u({ normalizedRequest: "add a new database table for orders" }),
      contextFiles: files,
      index: undefined,
      depGraph: buildGraph(files),
      memoryEntries: [],
      requireWebExpoParity: false,
      passCount: 1,
    });
    expect(result.missing.some((m) => m.kind === "db_schema")).toBe(true);
  });

  test("missing api_contract evidence flags the right kind", () => {
    const files = [file("orders/service.ts")];
    const result = checkSufficiency({
      understanding: u({ normalizedRequest: "add a new api endpoint for orders" }),
      contextFiles: files,
      index: undefined,
      depGraph: buildGraph(files),
      memoryEntries: [],
      requireWebExpoParity: false,
      passCount: 1,
    });
    expect(result.missing.some((m) => m.kind === "api_contract")).toBe(true);
  });

  test("missing config_env evidence flags the right kind", () => {
    const files = [file("orders/service.ts")];
    const result = checkSufficiency({
      understanding: u({ normalizedRequest: "read the api key from env config" }),
      contextFiles: files,
      index: undefined,
      depGraph: buildGraph(files),
      memoryEntries: [],
      requireWebExpoParity: false,
      passCount: 1,
    });
    expect(result.missing.some((m) => m.kind === "config_env")).toBe(true);
  });

  test("missing related_test evidence flags the right kind", () => {
    const files = [file("orders/service.ts")];
    const result = checkSufficiency({
      understanding: u(),
      contextFiles: files,
      index: undefined,
      depGraph: buildGraph(files),
      memoryEntries: [],
      requireWebExpoParity: false,
      passCount: 1,
    });
    expect(result.missing.some((m) => m.kind === "related_test")).toBe(true);
  });

  test("missing web_expo_parity evidence flags the right kind when required", () => {
    const files = [file("expo/orders/service.ts")];
    const result = checkSufficiency({
      understanding: u(),
      contextFiles: files,
      index: undefined,
      depGraph: buildGraph(files),
      memoryEntries: [],
      requireWebExpoParity: true,
      passCount: 1,
    });
    expect(result.missing.some((m) => m.kind === "web_expo_parity")).toBe(true);
  });

  test("missing direct_dependency evidence flags the right kind", () => {
    const files = [file("orders/lonely.ts", "const x = 1;")];
    const result = checkSufficiency({
      understanding: u(),
      contextFiles: files,
      index: undefined,
      depGraph: buildGraph(files),
      memoryEntries: [],
      requireWebExpoParity: false,
      passCount: 1,
    });
    expect(result.missing.some((m) => m.kind === "direct_dependency")).toBe(true);
  });

  test("memory_vs_code conflict always resolves to prefer_code", () => {
    const files = [file("orders/service.ts", "export function checkout() {}")];
    const result = checkSufficiency({
      understanding: u(),
      contextFiles: files,
      index: undefined,
      depGraph: buildGraph(files),
      memoryEntries: [{ key: "m1", text: "the orders checkout function doesn't exist yet", touchesAreas: ["orders"] }],
      requireWebExpoParity: false,
      passCount: 1,
    });
    expect(result.conflicts.length).toBeGreaterThan(0);
    expect(result.conflicts[0].resolution).toBe("prefer_code");
  });

  test("requiresClarification from Phase 1 always yields clarify action", () => {
    const files = [file("orders/service.ts"), file("orders/service.test.ts")];
    const result = checkSufficiency({
      understanding: u({ requiresClarification: true, clarificationQuestion: "Which orders feature?" }),
      contextFiles: files,
      index: undefined,
      depGraph: buildGraph(files),
      memoryEntries: [],
      requireWebExpoParity: false,
      passCount: 1,
    });
    expect(result.action).toEqual({ type: "clarify", question: "Which orders feature?" });
  });

  test("loop never exceeds 2 passes: pass 2 with still-missing evidence escalates instead of looping again", () => {
    const result = checkSufficiency({
      understanding: u({ likelyProjectAreas: ["billing", "shipping", "returns", "invoices", "refunds", "tax"] }),
      contextFiles: [file("orders/service.ts")],
      index: undefined,
      depGraph: buildGraph([file("orders/service.ts")]),
      memoryEntries: [],
      requireWebExpoParity: false,
      passCount: 2,
    });
    expect(result.action.type === "reduce_scope" || result.action.type === "clarify").toBe(true);
  });

  test("irreconcilable conflict after max passes yields stop", () => {
    const files = [file("orders/service.ts", "export function checkout() {}")];
    const result = checkSufficiency({
      understanding: u(),
      contextFiles: files,
      index: undefined,
      depGraph: buildGraph(files),
      memoryEntries: [{ key: "m1", text: "the orders checkout function doesn't exist yet", touchesAreas: ["orders"] }],
      requireWebExpoParity: false,
      passCount: 2,
    });
    expect(result.action.type).toBe("stop");
  });

  test("conflict on pass 1 (not yet at max) marks memory stale instead of stopping", () => {
    const files = [file("orders/service.ts", "export function checkout() {}")];
    const result = checkSufficiency({
      understanding: u(),
      contextFiles: files,
      index: undefined,
      depGraph: buildGraph(files),
      memoryEntries: [{ key: "m1", text: "the orders checkout function doesn't exist yet", touchesAreas: ["orders"] }],
      requireWebExpoParity: false,
      passCount: 1,
    });
    expect(result.action.type).toBe("mark_memory_stale");
  });

  test("missing evidence with no depGraph is still reported honestly, not silently passing", () => {
    const files = [file("orders/service.ts")];
    const result = checkSufficiency({
      understanding: u({ likelyProjectAreas: ["billing"] }),
      contextFiles: files,
      index: undefined,
      depGraph: undefined,
      memoryEntries: [],
      requireWebExpoParity: false,
      passCount: 1,
    });
    expect(result.missing.some((m) => m.kind === "owner_file")).toBe(true);
  });

  test("passCount is carried through unchanged on the result", () => {
    const files = [file("orders/service.ts"), file("orders/service.test.ts"), file("functions/orders.ts")];
    const result = checkSufficiency({
      understanding: u(),
      contextFiles: files,
      index: undefined,
      depGraph: buildGraph(files),
      memoryEntries: [],
      requireWebExpoParity: false,
      passCount: 1,
    });
    expect(result.passCount).toBe(1);
  });
});
