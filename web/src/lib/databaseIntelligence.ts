/**
 * AUN2 Project Brain phase (web) — Section 7: Database Intelligence.
 *
 * Unlike architectureModel.ts's "database" role (a single-file bucket), this
 * builds a real table/schema/relation model by scanning raw file content
 * for:
 *  - SQL `CREATE TABLE name (col1 type, col2 type, ...)` definitions
 *  - Prisma-style `model Name { field Type ... }` blocks
 *  - Supabase/PostgREST usage sites: `.from("table")` / `.from('table')`
 *
 * Schema-defined tables get real columns; usage-only tables (referenced via
 * `.from()` but never defined in this project's own files, e.g. a table
 * created directly in the Supabase dashboard) are still tracked, honestly
 * labeled as "schema not found in project files" rather than guessed at.
 * Relations are inferred from column names ending in `_id` whose prefix
 * matches another known table's singular name — a real, checkable
 * heuristic, not a guess presented as certain. Zero added AI calls, never
 * throws. Mirrors expo/lib/databaseIntelligence.ts exactly.
 */
import type { ProjectFile } from "@/lib/types";

export interface DbColumn {
  name: string;
  type: string;
}

export interface DbRelation {
  column: string;
  refTable: string;
}

export interface DbTable {
  name: string;
  columns: DbColumn[];
  /** Files where this table's schema is actually defined (SQL/Prisma). Empty = usage-only. */
  definedIn: string[];
  /** Files that query/use this table (e.g. Supabase `.from()`). */
  usedIn: string[];
  relations: DbRelation[];
}

const CREATE_TABLE_RE = /CREATE\s+TABLE\s+(?:IF\s+NOT\s+EXISTS\s+)?["`]?([a-zA-Z_][a-zA-Z0-9_]*)["`]?\s*\(([\s\S]*?)\)\s*;/gi;
const PRISMA_MODEL_RE = /\bmodel\s+([A-Za-z_][A-Za-z0-9_]*)\s*\{([\s\S]*?)\}/g;
const SUPABASE_FROM_RE = /\.from\s*\(\s*[`'"]([a-zA-Z_][a-zA-Z0-9_]*)[`'"]\s*\)/g;

function parseSqlColumns(body: string): DbColumn[] {
  const cols: DbColumn[] = [];
  const lines = body.split(",").map((l) => l.trim()).filter(Boolean);
  for (const line of lines) {
    const m = line.match(/^["`]?([a-zA-Z_][a-zA-Z0-9_]*)["`]?\s+([A-Za-z][A-Za-z0-9_() ]*)/);
    if (!m) continue;
    const name = m[1];
    if (/^(primary|foreign|unique|constraint|check|references)$/i.test(name)) continue;
    cols.push({ name, type: m[2].trim().split(/\s+/)[0] });
  }
  return cols.slice(0, 30);
}

function parsePrismaColumns(body: string): DbColumn[] {
  const cols: DbColumn[] = [];
  for (const raw of body.split("\n")) {
    const line = raw.trim();
    const m = line.match(/^([a-zA-Z_][a-zA-Z0-9_]*)\s+([A-Za-z][A-Za-z0-9_?\[\]]*)/);
    if (!m || /^(@@|\/\/)/.test(line)) continue;
    cols.push({ name: m[1], type: m[2] });
  }
  return cols.slice(0, 30);
}

export interface DatabaseModel {
  tables: DbTable[];
}

/**
 * Section 7 — scans raw file content (not the summarized ProjectIndex) for
 * real schema definitions and usage sites, merges them by table name, and
 * infers foreign-key-style relations from `_id`-suffixed columns.
 */
export function buildDatabaseModel(files: ProjectFile[]): DatabaseModel {
  const tables = new Map<string, DbTable>();
  const ensure = (name: string): DbTable => {
    const key = name.toLowerCase();
    let t = tables.get(key);
    if (!t) {
      t = { name, columns: [], definedIn: [], usedIn: [], relations: [] };
      tables.set(key, t);
    }
    return t;
  };

  for (const file of files) {
    let content: string;
    try {
      content = file.content;
    } catch {
      continue;
    }

    let m: RegExpExecArray | null;
    const sqlRe = new RegExp(CREATE_TABLE_RE);
    while ((m = sqlRe.exec(content))) {
      const t = ensure(m[1]);
      if (!t.definedIn.includes(file.path)) t.definedIn.push(file.path);
      const cols = parseSqlColumns(m[2]);
      for (const c of cols) if (!t.columns.some((existing) => existing.name === c.name)) t.columns.push(c);
    }

    const prismaRe = new RegExp(PRISMA_MODEL_RE);
    while ((m = prismaRe.exec(content))) {
      const t = ensure(m[1]);
      if (!t.definedIn.includes(file.path)) t.definedIn.push(file.path);
      const cols = parsePrismaColumns(m[2]);
      for (const c of cols) if (!t.columns.some((existing) => existing.name === c.name)) t.columns.push(c);
    }

    const fromRe = new RegExp(SUPABASE_FROM_RE);
    while ((m = fromRe.exec(content))) {
      const t = ensure(m[1]);
      if (!t.usedIn.includes(file.path)) t.usedIn.push(file.path);
    }
  }

  const names = Array.from(tables.values()).map((t) => t.name.toLowerCase());
  for (const t of tables.values()) {
    for (const c of t.columns) {
      const fkMatch = c.name.match(/^([a-zA-Z_]+)_id$/i);
      if (!fkMatch) continue;
      const prefix = fkMatch[1].toLowerCase();
      const candidate = names.find((n) => n === prefix || n === `${prefix}s` || n === `${prefix}es`);
      if (candidate && candidate !== t.name.toLowerCase()) {
        t.relations.push({ column: c.name, refTable: candidate });
      }
    }
  }

  return { tables: Array.from(tables.values()).slice(0, 40) };
}

/** Compact prompt block, mirrors formatApiModel/formatFeatureMap's style. */
export function formatDatabaseModel(model: DatabaseModel): string {
  if (model.tables.length === 0) return "";
  return model.tables
    .map((t) => {
      const bits: string[] = [];
      if (t.columns.length > 0) bits.push(`columns: ${t.columns.slice(0, 10).map((c) => `${c.name}:${c.type}`).join(", ")}`);
      if (t.relations.length > 0) bits.push(`relates to: ${t.relations.map((r) => `${r.refTable} (via ${r.column})`).join(", ")}`);
      if (t.definedIn.length > 0) bits.push(`schema in: ${t.definedIn.slice(0, 2).join(", ")}`);
      else bits.push("schema not found in project files — likely defined outside the codebase (e.g. Supabase dashboard)");
      if (t.usedIn.length > 0) bits.push(`used in: ${t.usedIn.slice(0, 5).join(", ")}${t.usedIn.length > 5 ? ", …" : ""}`);
      return `- ${t.name} — ${bits.join(" | ")}`;
    })
    .join("\n");
}
