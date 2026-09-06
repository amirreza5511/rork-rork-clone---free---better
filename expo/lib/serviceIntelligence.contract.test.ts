/**
 * AUN2 Project Brain phase — contract tests for serviceIntelligence.ts
 * (Section 9). Proves real per-service detection and capability linking
 * on realistic multi-file source, not mocks.
 */
import { describe, expect, test } from "bun:test";
import type { ProjectFile } from "@/lib/buildProjects";
import { buildProjectIndex } from "@/lib/projectIndex";
import { buildServiceModel, formatServiceModel } from "@/lib/serviceIntelligence";

describe("serviceIntelligence (AUN2 Project Brain, Section 9)", () => {
  test("detects a real Supabase usage signature and links the file", () => {
    const files: ProjectFile[] = [{ path: "src/services/posts.ts", content: "import { supabase } from './client'; export async function getPosts() { return supabase.from('posts').select('*'); }" }];
    const index = buildProjectIndex("p", files);
    const model = buildServiceModel(files, index);
    const supa = model.services.find((s) => s.name === "Supabase");
    expect(supa).toBeDefined();
    expect(supa!.definedIn).toEqual(["src/services/posts.ts"]);
  });

  test("attaches the file's real exported function names as capabilities", () => {
    const files: ProjectFile[] = [{ path: "src/services/stripe.ts", content: "export function chargeCard() {} export function refund() { stripe.refunds.create(); }" }];
    const index = buildProjectIndex("p", files);
    const model = buildServiceModel(files, index);
    const stripe = model.services.find((s) => s.name === "Stripe");
    expect(stripe!.capabilities).toContain("chargeCard");
    expect(stripe!.capabilities).toContain("refund");
  });

  test("links the same service across multiple files", () => {
    const files: ProjectFile[] = [
      { path: "src/a.ts", content: "openai.chat.completions.create();" },
      { path: "src/b.ts", content: "const client = new OpenAI();" },
    ];
    const index = buildProjectIndex("p", files);
    const model = buildServiceModel(files, index);
    const openai = model.services.find((s) => s.name === "OpenAI");
    expect(openai!.definedIn.sort()).toEqual(["src/a.ts", "src/b.ts"]);
  });

  test("formatServiceModel is empty when no known service signatures are found", () => {
    const files: ProjectFile[] = [{ path: "src/a.ts", content: "const x = 1;" }];
    expect(formatServiceModel(buildServiceModel(files, buildProjectIndex("p", files)))).toBe("");
  });
});
