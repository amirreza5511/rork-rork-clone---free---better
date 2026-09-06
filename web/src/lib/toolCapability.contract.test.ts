/**
 * AUN2 Phase 3 (Tool Intelligence Platform), Section 8 — web mirror of
 * expo/lib/toolCapability.contract.test.ts.
 */
import { describe, expect, test } from "vitest";
import { checkToolCapability, formatCapabilityError } from "@/lib/toolCapability";
import type { ToolDefinition } from "@/lib/toolRegistry";

const searchProjectDef: ToolDefinition = {
  id: "search_project",
  kind: "builtin",
  name: "search_project",
  description: "",
  inputSchema: { type: "object", properties: { query: { type: "string" } }, required: ["query"] },
};

describe("toolCapability (AUN2 Phase 3, Section 8)", () => {
  test("passes when every required field is present", () => {
    const check = checkToolCapability(searchProjectDef, { query: "find file" });
    expect(check.valid).toBe(true);
    expect(check.missingFields).toEqual([]);
  });

  test("flags a genuinely missing required field", () => {
    const check = checkToolCapability(searchProjectDef, {});
    expect(check.valid).toBe(false);
    expect(check.missingFields).toEqual(["query"]);
  });

  test("treats an empty string as missing, not present", () => {
    const check = checkToolCapability(searchProjectDef, { query: "" });
    expect(check.valid).toBe(false);
    expect(check.missingFields).toEqual(["query"]);
  });

  test("passes through a tool with no declared schema (nothing required)", () => {
    const noSchemaDef: ToolDefinition = { id: "x", kind: "builtin", name: "x", description: "" };
    expect(checkToolCapability(noSchemaDef, {}).valid).toBe(true);
  });

  test("formatCapabilityError names the tool and every missing field", () => {
    const check = checkToolCapability(searchProjectDef, {});
    expect(formatCapabilityError(searchProjectDef, check)).toBe('Tool error: "search_project" is missing required field(s): query.');
  });
});
