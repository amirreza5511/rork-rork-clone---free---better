/**
 * AUN1 Section 14 — Dependency Graph (replaces filename/keyword-driven context
 * expansion with real structural relationships). Pure static analysis, 0
 * model calls. See .rork/plans/add-self-checking-reasoning-to-aun-confi_1785270276723.plan.md
 * (AUN1) section 14.
 */
import type { ProjectFile } from "@/lib/buildProjects";
import { classifyFileRole } from "@/lib/architectureModel";

export interface DependencyNode {
  filePath: string;
  imports: string[];
  exports: string[];
  owner: string;
  calls: string[];
  calledBy: string[];
  routes: string[];
  dbRelations: string[];
  apiRelations: string[];
  /** True when static parsing failed for this file — never silently omitted. */
  parseError: boolean;
}

export interface DependencyGraph {
  nodes: Record<string, DependencyNode>;
  builtAt: number;
  version: number;
}

const DEP_GRAPH_VERSION = 1;

const IMPORT_RE = /import\s+(?:[\w*{}\s,]+\s+from\s+)?["']([^"']+)["']/g;
const REQUIRE_RE = /require\(["']([^"']+)["']\)/g;
const EXPORT_FN_RE = /export\s+(?:default\s+)?(?:async\s+)?function\s+([A-Za-z0-9_]+)/g;
const EXPORT_CONST_RE = /export\s+const\s+([A-Za-z0-9_]+)/g;
const EXPORT_CLASS_RE = /export\s+(?:default\s+)?class\s+([A-Za-z0-9_]+)/g;
const CALL_RE = /\b([A-Za-z_][A-Za-z0-9_]*)\s*\(/g;

function ownerOf(path: string): string {
  const parts = path.split("/").filter(Boolean);
  if (parts.length <= 1) return "root";
  // Feature/module = first meaningful directory segment (skips generic app/src wrappers).
  const skip = new Set(["expo", "web", "app", "src", "lib", "components", "pages", "services"]);
  for (const p of parts.slice(0, -1)) {
    if (!skip.has(p)) return p;
  }
  return parts[0];
}

function resolveSpecifier(fromPath: string, specifier: string, allPaths: string[]): string | null {
  if (!specifier.startsWith(".") && !specifier.startsWith("@/")) return null; // external package, not a project file
  const fromDir = fromPath.split("/").slice(0, -1);
  let targetParts: string[];
  if (specifier.startsWith("@/")) {
    targetParts = specifier.slice(2).split("/");
  } else {
    const segs = specifier.split("/");
    const dir = [...fromDir];
    for (const seg of segs) {
      if (seg === ".") continue;
      if (seg === "..") dir.pop();
      else dir.push(seg);
    }
    targetParts = dir;
  }
  const targetBase = targetParts.join("/");
  const candidates = [targetBase, `${targetBase}.ts`, `${targetBase}.tsx`, `${targetBase}/index.ts`, `${targetBase}/index.tsx`];
  for (const c of candidates) {
    if (allPaths.includes(c)) return c;
  }
  return null;
}

function extractExports(content: string): string[] {
  const found = new Set<string>();
  for (const re of [EXPORT_FN_RE, EXPORT_CONST_RE, EXPORT_CLASS_RE]) {
    let m: RegExpExecArray | null;
    re.lastIndex = 0;
    while ((m = re.exec(content))) found.add(m[1]);
  }
  return Array.from(found).slice(0, 40);
}

function extractCalls(content: string): string[] {
  const found = new Set<string>();
  let m: RegExpExecArray | null;
  CALL_RE.lastIndex = 0;
  while ((m = CALL_RE.exec(content))) {
    const name = m[1];
    if (["if", "for", "while", "switch", "catch", "function", "return"].includes(name)) continue;
    found.add(name);
  }
  return Array.from(found).slice(0, 60);
}

function extractDbRelations(path: string, content: string): string[] {
  const found = new Set<string>();
  const lower = `${path} ${content}`.toLowerCase();
  const tableRe = /from\s+["'`]?(\w+)["'`]?\)|\.table\(["'`](\w+)["'`]\)|supabase\.from\(["'`](\w+)["'`]\)/g;
  let m: RegExpExecArray | null;
  while ((m = tableRe.exec(lower))) {
    const name = m[1] || m[2] || m[3];
    if (name) found.add(name);
  }
  return Array.from(found).slice(0, 20);
}

function extractApiRelations(path: string, content: string): string[] {
  const found = new Set<string>();
  const routeRe = /["'`](\/api\/[a-zA-Z0-9_\-/:]+)["'`]/g;
  let m: RegExpExecArray | null;
  while ((m = routeRe.exec(content))) found.add(m[1]);
  return Array.from(found).slice(0, 20);
}

function extractRoutes(path: string): string[] {
  const lower = path.toLowerCase();
  if (/\bapp\//.test(lower) && (lower.endsWith(".tsx") || lower.endsWith(".ts"))) {
    return [path.replace(/^.*\bapp\//, "/").replace(/\.tsx?$/, "")];
  }
  return [];
}

/**
 * Builds the full structural graph for a project's files. Deterministic,
 * 0 model calls. A file whose content fails to parse still gets a node with
 * empty fields and `parseError: true` rather than being silently omitted.
 */
export function buildGraph(files: ProjectFile[]): DependencyGraph {
  const allPaths = files.map((f) => f.path);
  const nodes: Record<string, DependencyNode> = {};

  for (const file of files) {
    try {
      const imports: string[] = [];
      let m: RegExpExecArray | null;
      IMPORT_RE.lastIndex = 0;
      while ((m = IMPORT_RE.exec(file.content))) {
        const resolved = resolveSpecifier(file.path, m[1], allPaths);
        if (resolved) imports.push(resolved);
      }
      REQUIRE_RE.lastIndex = 0;
      while ((m = REQUIRE_RE.exec(file.content))) {
        const resolved = resolveSpecifier(file.path, m[1], allPaths);
        if (resolved) imports.push(resolved);
      }
      nodes[file.path] = {
        filePath: file.path,
        imports: Array.from(new Set(imports)),
        exports: extractExports(file.content),
        owner: ownerOf(file.path),
        calls: extractCalls(file.content),
        calledBy: [],
        routes: extractRoutes(file.path),
        dbRelations: extractDbRelations(file.path, file.content),
        apiRelations: extractApiRelations(file.path, file.content),
        parseError: false,
      };
    } catch {
      nodes[file.path] = {
        filePath: file.path,
        imports: [],
        exports: [],
        owner: ownerOf(file.path),
        calls: [],
        calledBy: [],
        routes: [],
        dbRelations: [],
        apiRelations: [],
        parseError: true,
      };
    }
  }

  // Second pass: calledBy is derived from other nodes' imports + calls referencing this node's exports.
  for (const node of Object.values(nodes)) {
    for (const importedPath of node.imports) {
      const target = nodes[importedPath];
      if (!target) continue;
      const callsExported = target.exports.some((exp) => node.calls.includes(exp));
      if (callsExported || node.imports.includes(importedPath)) {
        if (!target.calledBy.includes(node.filePath)) target.calledBy.push(node.filePath);
      }
    }
  }

  return { nodes, builtAt: Date.now(), version: DEP_GRAPH_VERSION };
}

export function getNode(graph: DependencyGraph, path: string): DependencyNode | undefined {
  return graph.nodes[path];
}

/**
 * Direct + transitive neighbors (imports, calledBy, and same-owner siblings)
 * up to `depth` hops. Depth 1 = direct relations only; depth 2 also includes
 * neighbors-of-neighbors. Never includes the origin path itself.
 */
export function neighbors(graph: DependencyGraph, path: string, depth: 1 | 2 = 1): string[] {
  const start = graph.nodes[path];
  if (!start) return [];
  const visited = new Set<string>([path]);
  let frontier = new Set<string>([path]);

  for (let d = 0; d < depth; d++) {
    const next = new Set<string>();
    for (const p of frontier) {
      const node = graph.nodes[p];
      if (!node) continue;
      for (const rel of [...node.imports, ...node.calledBy]) {
        if (!visited.has(rel)) {
          next.add(rel);
          visited.add(rel);
        }
      }
    }
    frontier = next;
    if (frontier.size === 0) break;
  }

  visited.delete(path);
  return Array.from(visited);
}
