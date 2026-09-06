/**
 * AUN2 Project Brain phase — contract tests for apiIntelligence.ts (Section 6).
 * Proves real endpoint extraction/linking on realistic multi-file source,
 * not mocks.
 */
import { describe, expect, test } from "bun:test";
import type { ProjectFile } from "@/lib/buildProjects";
import { buildApiModel, formatApiModel } from "@/lib/apiIntelligence";

describe("apiIntelligence (AUN2 Project Brain, Section 6)", () => {
  test("links a server route definition to its client caller by normalized method+path", () => {
    const files: ProjectFile[] = [
      { path: "functions/api.ts", content: `app.get("/api/users", (req, res) => { res.json([]); });` },
      { path: "src/services/users.ts", content: `export async function getUsers() { return fetch("/api/users"); }` },
    ];
    const model = buildApiModel(files);
    const endpoint = model.endpoints.find((e) => e.path === "/api/users" && e.method === "GET");
    expect(endpoint).toBeDefined();
    expect(endpoint!.definedIn).toEqual(["functions/api.ts"]);
    expect(endpoint!.calledFrom).toEqual(["src/services/users.ts"]);
  });

  test("reads explicit method from fetch options and from axios call style", () => {
    const files: ProjectFile[] = [
      { path: "src/a.ts", content: `fetch("/api/orders", { method: "POST", body: JSON.stringify({}) });` },
      { path: "src/b.ts", content: `axios.delete("/api/orders/1");` },
    ];
    const model = buildApiModel(files);
    expect(model.endpoints.find((e) => e.method === "POST" && e.path === "/api/orders")).toBeDefined();
    expect(model.endpoints.find((e) => e.method === "DELETE" && e.path === "/api/orders/1")).toBeDefined();
  });

  test("normalizes template-literal path params so different ids collapse to one endpoint", () => {
    const files: ProjectFile[] = [
      { path: "src/a.ts", content: "fetch(`/api/users/${id}`);" },
      { path: "src/b.ts", content: "fetch(`/api/users/${userId}`);" },
    ];
    const model = buildApiModel(files);
    const matching = model.endpoints.filter((e) => e.path === "/api/users/:param");
    expect(matching.length).toBe(1);
    expect(matching[0].calledFrom.sort()).toEqual(["src/a.ts", "src/b.ts"]);
  });

  test("flags a client call with no local server handler as likely external/backend", () => {
    const files: ProjectFile[] = [{ path: "src/a.ts", content: `fetch("/api/external-thing");` }];
    const block = formatApiModel(buildApiModel(files));
    expect(block).toContain("no local handler found");
  });

  test("formatApiModel is empty when no endpoints found", () => {
    expect(formatApiModel(buildApiModel([{ path: "src/a.ts", content: "const x = 1;" }]))).toBe("");
  });
});
