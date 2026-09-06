/**
 * AUN2 Project Brain phase — contract tests for databaseIntelligence.ts
 * (Section 7). Proves real schema/usage extraction and relation inference
 * on realistic multi-file source, not mocks.
 */
import { describe, expect, test } from "bun:test";
import type { ProjectFile } from "@/lib/buildProjects";
import { buildDatabaseModel, formatDatabaseModel } from "@/lib/databaseIntelligence";

describe("databaseIntelligence (AUN2 Project Brain, Section 7)", () => {
  test("parses a real SQL CREATE TABLE schema into columns", () => {
    const files: ProjectFile[] = [
      {
        path: "supabase/migrations/001_init.sql",
        content: `CREATE TABLE users (\n  id uuid primary key,\n  email text,\n  created_at timestamp\n);`,
      },
    ];
    const model = buildDatabaseModel(files);
    const users = model.tables.find((t) => t.name === "users");
    expect(users).toBeDefined();
    expect(users!.columns.map((c) => c.name)).toEqual(["id", "email", "created_at"]);
    expect(users!.definedIn).toEqual(["supabase/migrations/001_init.sql"]);
  });

  test("infers a foreign-key relation from an _id column matching another known table", () => {
    const files: ProjectFile[] = [
      { path: "schema.sql", content: `CREATE TABLE users (id uuid);` },
      { path: "schema2.sql", content: `CREATE TABLE orders (id uuid, user_id uuid, total int);` },
    ];
    const model = buildDatabaseModel(files);
    const orders = model.tables.find((t) => t.name === "orders");
    expect(orders!.relations).toEqual([{ column: "user_id", refTable: "users" }]);
  });

  test("tracks a Supabase .from() usage site even with no local schema, and labels it honestly", () => {
    const files: ProjectFile[] = [
      { path: "src/services/posts.ts", content: `await supabase.from("posts").select("*");` },
    ];
    const model = buildDatabaseModel(files);
    const posts = model.tables.find((t) => t.name === "posts");
    expect(posts).toBeDefined();
    expect(posts!.definedIn).toEqual([]);
    expect(posts!.usedIn).toEqual(["src/services/posts.ts"]);
    const block = formatDatabaseModel(model);
    expect(block).toContain("schema not found in project files");
  });

  test("parses a Prisma model block into columns", () => {
    const files: ProjectFile[] = [
      { path: "prisma/schema.prisma", content: `model Post {\n  id String\n  title String\n  authorId String\n}` },
    ];
    const model = buildDatabaseModel(files);
    const post = model.tables.find((t) => t.name === "Post");
    expect(post!.columns.map((c) => c.name)).toEqual(["id", "title", "authorId"]);
  });

  test("formatDatabaseModel is empty when no tables found", () => {
    expect(formatDatabaseModel(buildDatabaseModel([{ path: "src/a.ts", content: "const x = 1;" }]))).toBe("");
  });
});
