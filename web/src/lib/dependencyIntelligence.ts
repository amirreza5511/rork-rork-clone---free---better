/**
 * AUN2 Project Brain phase (web mirror) — Section 10 (external half):
 * Dependency Intelligence for third-party packages. See expo/lib for the
 * full header — logic is byte-identical aside from the ProjectFile import.
 */
import type { ProjectFile } from "@/lib/types";

export interface ExternalDependency {
  name: string;
  version: string;
  dev: boolean;
  usedIn: string[];
}

export interface DependencyModel {
  dependencies: ExternalDependency[];
  unusedCount: number;
}

function findPackageJson(files: ProjectFile[]): ProjectFile | undefined {
  return files.find((f) => /(^|\/)package\.json$/.test(f.path));
}

const IMPORT_RE = /\b(?:from|require\()\s*['"]([^'".][^'"]*)['"]/g;

function extractImportedPackages(content: string): Set<string> {
  const found = new Set<string>();
  let m: RegExpExecArray | null;
  while ((m = IMPORT_RE.exec(content))) {
    const spec = m[1];
    if (spec.startsWith("@")) {
      const parts = spec.split("/");
      if (parts.length >= 2) found.add(`${parts[0]}/${parts[1]}`);
    } else {
      found.add(spec.split("/")[0]);
    }
  }
  return found;
}

export function buildDependencyModel(files: ProjectFile[]): DependencyModel {
  const pkg = findPackageJson(files);
  if (!pkg) return { dependencies: [], unusedCount: 0 };
  try {
    const json = JSON.parse(pkg.content) as { dependencies?: Record<string, string>; devDependencies?: Record<string, string> };
    const deps = { ...(json.dependencies ?? {}) };
    const devDeps = { ...(json.devDependencies ?? {}) };
    const usageByFile = files
      .filter((f) => f.path !== pkg.path && /\.[jt]sx?$/.test(f.path))
      .map((f) => ({ path: f.path, imports: extractImportedPackages(f.content) }));

    const build = (name: string, version: string, dev: boolean): ExternalDependency => {
      const usedIn = usageByFile.filter((u) => u.imports.has(name)).map((u) => u.path).slice(0, 15);
      return { name, version, dev, usedIn };
    };

    const dependencies: ExternalDependency[] = [
      ...Object.entries(deps).map(([name, version]) => build(name, version, false)),
      ...Object.entries(devDeps).map(([name, version]) => build(name, version, true)),
    ].slice(0, 200);

    const unusedCount = dependencies.filter((d) => !d.dev && d.usedIn.length === 0).length;
    return { dependencies, unusedCount };
  } catch {
    return { dependencies: [], unusedCount: 0 };
  }
}

export function formatDependencyModel(model: DependencyModel): string {
  if (model.dependencies.length === 0) return "";
  const unused = model.dependencies.filter((d) => !d.dev && d.usedIn.length === 0).slice(0, 10);
  const lines: string[] = [`${model.dependencies.length} declared package(s) in package.json.`];
  if (unused.length > 0) {
    lines.push(`Possibly-unused runtime dependencies (declared, no import found in project source): ${unused.map((d) => d.name).join(", ")}`);
  }
  return lines.join("\n");
}
