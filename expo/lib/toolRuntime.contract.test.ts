/**
 * AUN2 Phase 3 (Tool Intelligence Platform), Section 1 — dedicated contract
 * tests for the extracted toolRuntime.ts module.
 */
import { describe, expect, test } from "bun:test";
import { runToolCall } from "@/lib/toolRuntime";
import type { ProjectFile } from "@/lib/buildProjects";

const files: ProjectFile[] = [{ path: "app/index.tsx", content: "export default function Home() { return null; }" }];

describe("toolRuntime (AUN2 Phase 3, Section 1)", () => {
  test("search_project returns a real ToolResult built from formatSearchHits, not a raw string", async () => {
    const result = await runToolCall("search_project", { query: "Home" }, files);
    expect(result.ok).toBe(true);
    expect(result.output.length).toBeGreaterThan(0);
  });

  test("call_mcp_tool fails honestly (ok:false, real error) when no server is connected", async () => {
    const result = await runToolCall("call_mcp_tool", { server: "NoSuchServer", tool: "x" }, files);
    expect(result.ok).toBe(false);
    expect(result.error).toBeDefined();
  });

  test("an unknown tool name fails honestly instead of throwing", async () => {
    const result = await runToolCall("not_a_real_tool", {}, files);
    expect(result.ok).toBe(false);
    expect(result.error).toContain("Unknown tool");
  });
});
