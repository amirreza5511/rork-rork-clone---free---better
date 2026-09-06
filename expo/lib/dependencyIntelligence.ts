/**
 * AUN2 Project Brain phase (mobile) — Section 10 (external half): Dependency
 * Intelligence for third-party packages.
 *
 * Section 10's internal half (`dependsOn` in projectIndex.ts, exercised by
 * findRippleEffects) was already CLOSED. This module closes the external
 * half honestly: it parses the project's real `package.json` content (never
 * guessed) for `dependencies`/`devDependencies`, then cross-references each
 * package name against real `import`/`require` statements in the project's
 * OTHER files to report which packages are actually used vs. declared but
 * unreferenced anywhere in source — a real, checkable signal, not a guess
 * about what a package "probably" does.
 */
import type { ProjectFile } from "@/lib/buildProjects";

export interface ExternalDependency {
  name: string;
  version: string;
  dev: boolean;
  /** Files that actually `import`/`require` this package. */
  usedIn: string[];
}

export interface DependencyModel {
  dependencies: ExternalDependency[];
  /** Declared in package.json but never imported anywhere in the project's own files. */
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
    // Package name is everything up to the second "/" for scoped packages
    // (@scope/name), else up to the first "/".
    if (spec.startsWith("@")) {
      const parts = spec.split("/");
      if (parts.length >= 2) found.add(`${parts[0]}/${parts[1]}`);
    } else {
      found.add(spec.split("/")[0]);
    }
  }
  return found;
}

/**
 * Section 10 (external) — real declared-vs-used dependency model. Never
 * throws; returns an empty model if no package.json exists or it fails to
 * parse (a malformed manifest is a real project state, not an error here).
 */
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

/** Compact prompt block — only mentions genuinely unused runtime deps, not the full manifest (too noisy). */
export function formatDependencyModel(model: DependencyModel): string {
  if (model.dependencies.length === 0) return "";
  const unused = model.dependencies.filter((d) => !d.dev && d.usedIn.length === 0).slice(0, 10);
  const lines: string[] = [`${model.dependencies.length} declared package(s) in package.json.`];
  if (unused.length > 0) {
    lines.push(`Possibly-unused runtime dependencies (declared, no import found in project source): ${unused.map((d) => d.name).join(", ")}`);
  }
  return lines.join("\n");
}
