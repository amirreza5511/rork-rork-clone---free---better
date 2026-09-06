/**
 * Phase 24 (mobile mirror) — a structural model of "what kind of thing is
 * this project made of" (frontend, backend, database, auth, state, routing,
 * external, deployment, testing, shared), built from the Phase 7 index via
 * path/content heuristics. Zero added AI calls, never throws.
 */
import type { FileIndexEntry, ProjectIndex } from "@/lib/projectIndex";

export type ArchitectureRole =
  | "frontend"
  | "backend"
  | "database"
  | "auth"
  | "state"
  | "routing"
  | "external"
  | "deployment"
  | "testing"
  | "shared";

export const ROLE_LABEL_EXPORT: Record<ArchitectureRole, string> = {
  frontend: "Frontend / UI",
  backend: "Backend / API",
  database: "Database / persistence",
  auth: "Auth / identity",
  state: "State management",
  routing: "Routing / navigation",
  external: "External service integration",
  deployment: "Deployment / build config",
  testing: "Testing",
  shared: "Shared / utility",
};

export function classifyFileRole(path: string, entry?: FileIndexEntry): ArchitectureRole {
  const p = path.toLowerCase();
  const hay = `${p} ${entry?.purpose ?? ""} ${(entry?.exports ?? []).join(" ")}`.toLowerCase();

  if (/\.test\.|\.spec\.|\/test\/|\/tests\/|__tests__/.test(p)) return "testing";
  if (/app\.json|package\.json|tsconfig|eslint|babel\.config|metro\.config|dockerfile|gradle|xcodeproj|project\.pbxproj/.test(p)) return "deployment";
  if (/auth|login|signin|signup|session|jwt|oauth/.test(hay)) return "auth";
  if (/supabase|prisma|schema\.sql|migrations?\//.test(p) || /database|\bsql\b|\btable\b/.test(hay)) return "database";
  if (/api\/|server\/|backend\/|functions\//.test(p) || /endpoint|webhook|server route/.test(hay)) return "backend";
  if (/mcp|companion|providers|toolkit/.test(p) || /external api|third-party|integration/.test(hay)) return "external";
  if (/router|routes?\.tsx?$|navigation|_layout|\[id\]/.test(p)) return "routing";
  if (/context|store|provider|memory\.ts|state/.test(hay)) return "state";
  if (/component|page|screen|view|\.css$|\.html$/.test(p)) return "frontend";
  return "shared";
}

export interface ArchitectureModel {
  projectId: string;
  roles: Partial<Record<ArchitectureRole, string[]>>;
  updatedAt: number;
}

export function buildArchitectureModel(index: ProjectIndex): ArchitectureModel {
  const roles: Partial<Record<ArchitectureRole, string[]>> = {};
  for (const entry of Object.values(index.files)) {
    const role = classifyFileRole(entry.path, entry);
    (roles[role] ??= []).push(entry.path);
  }
  return { projectId: index.projectId, roles, updatedAt: index.updatedAt };
}

export function roleOf(model: ArchitectureModel, path: string): ArchitectureRole | undefined {
  for (const [role, paths] of Object.entries(model.roles) as [ArchitectureRole, string[]][]) {
    if (paths.includes(path)) return role;
  }
  return undefined;
}

const CROSS_BOUNDARY_KEYWORDS: Partial<Record<ArchitectureRole, string[]>> = {
  auth: ["auth", "login", "sign in", "sign up", "session", "password", "account"],
  database: ["database", "table", "schema", "migration", "supabase", "persist", "storage"],
  backend: ["backend", "server", "api", "endpoint", "webhook"],
  deployment: ["deploy", "build config", "ci", "pipeline"],
};

/** Non-blocking flag: does the request's own wording justify touching this sensitive role? */
export function detectBoundaryFlags(model: ArchitectureModel, candidatePaths: string[], requestText: string): string[] {
  const reqLower = requestText.toLowerCase();
  const flags: string[] = [];
  for (const path of candidatePaths) {
    const role = roleOf(model, path);
    if (!role) continue;
    const keywords = CROSS_BOUNDARY_KEYWORDS[role];
    if (!keywords) continue;
    const mentioned = keywords.some((k) => reqLower.includes(k));
    if (!mentioned) {
      flags.push(`${path} is classified as ${ROLE_LABEL_EXPORT[role]}, but the request doesn't mention that area — confirm this edit is actually intended before changing it.`);
    }
  }
  return flags;
}

export function formatArchitectureModel(model: ArchitectureModel): string {
  const entries = (Object.entries(model.roles) as [ArchitectureRole, string[]][]).filter(([, paths]) => paths.length > 0);
  if (entries.length === 0) return "";
  return entries
    .map(([role, paths]) => `${ROLE_LABEL_EXPORT[role]} (${paths.length}): ${paths.slice(0, 12).join(", ")}${paths.length > 12 ? ", …" : ""}`)
    .join("\n");
}
