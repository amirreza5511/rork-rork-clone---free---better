/**
 * AUN2 Project Brain phase (web mirror) — Section 27: Cross-Language
 * Understanding. See expo/lib/crossLanguageModel.ts for the full header —
 * logic is byte-identical aside from the ProjectFile import path.
 */
import type { ProjectFile } from "@/lib/types";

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
  if (entries.length <= 1) return "";
  return `This project spans ${entries.length} language(s): ${entries.map(([lang, paths]) => `${lang} (${paths.length} files)`).join(", ")}.`;
}
