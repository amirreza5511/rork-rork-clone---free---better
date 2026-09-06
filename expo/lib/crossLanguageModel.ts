/**
 * AUN2 Project Brain phase (mobile) — Section 27: Cross-Language Understanding.
 *
 * `projectIndex.ts`'s extraction is JS/TS-shaped regex only (function/const/
 * class declarations). This module adds an honest LANGUAGE classification
 * layer on top of the existing index so the brain can at least state which
 * language each file is in and group counts — real, bounded groundwork for
 * reasoning across languages, NOT a claim of parsing Swift/Kotlin/SQL with
 * the same depth as JS/TS (which would require language-specific parsers
 * this module does not attempt to fake).
 */
import type { ProjectFile } from "@/lib/buildProjects";

export type ProjectLanguage = "typescript" | "javascript" | "swift" | "kotlin" | "sql" | "json" | "css" | "html" | "markdown" | "yaml" | "other";

const EXT_TO_LANGUAGE: Record<string, ProjectLanguage> = {
  ts: "typescript",
  tsx: "typescript",
  js: "javascript",
  jsx: "javascript",
  swift: "swift",
  kt: "kotlin",
  kts: "kotlin",
  sql: "sql",
  json: "json",
  css: "css",
  html: "html",
  md: "markdown",
  yml: "yaml",
  yaml: "yaml",
};

export function classifyLanguage(path: string): ProjectLanguage {
  const ext = path.split(".").pop()?.toLowerCase() ?? "";
  return EXT_TO_LANGUAGE[ext] ?? "other";
}

export interface CrossLanguageModel {
  byLanguage: Partial<Record<ProjectLanguage, string[]>>;
  languageCount: number;
}

/**
 * Section 27 — groups every file by its real language (extension-based,
 * stated honestly as the bound), so the brain can report "this project
 * spans N languages: X files TS, Y files Swift, ..." instead of silently
 * treating every file as JS/TS-shaped.
 */
export function buildCrossLanguageModel(files: ProjectFile[]): CrossLanguageModel {
  const byLanguage: Partial<Record<ProjectLanguage, string[]>> = {};
  for (const f of files) {
    const lang = classifyLanguage(f.path);
    (byLanguage[lang] ??= []).push(f.path);
  }
  const languageCount = Object.keys(byLanguage).filter((l) => l !== "other").length;
  return { byLanguage, languageCount };
}

export function formatCrossLanguageModel(model: CrossLanguageModel): string {
  const entries = (Object.entries(model.byLanguage) as [ProjectLanguage, string[]][]).filter(([lang]) => lang !== "other");
  if (entries.length <= 1) return ""; // single-language project — not worth a block
  return `This project spans ${entries.length} language(s): ${entries.map(([lang, paths]) => `${lang} (${paths.length} files)`).join(", ")}.`;
}
