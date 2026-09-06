import JSZip from "jszip";

import type { ProjectFile } from "./types";

/** Downloads a project's files as a ZIP archive. */
export async function exportProjectZip(name: string, files: ProjectFile[]): Promise<void> {
  const zip = new JSZip();
  for (const file of files) zip.file(file.path, file.content);
  const blob = await zip.generateAsync({ type: "blob" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `${name.replace(/[^a-zA-Z0-9-_ ]/g, "").trim() || "app"}.zip`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}

const TEXT_EXTENSIONS = /\.(html?|css|js|mjs|json|txt|md|svg|xml)$/i;

/** Reads a ZIP back into project files (text files only, max 40 files). */
export async function importProjectZip(file: File): Promise<ProjectFile[]> {
  const zip = await JSZip.loadAsync(file);
  const files: ProjectFile[] = [];
  const entries = Object.values(zip.files).filter((e) => !e.dir && TEXT_EXTENSIONS.test(e.name));
  for (const entry of entries.slice(0, 40)) {
    const content = await entry.async("string");
    // strip any leading folder so index.html sits at the root
    const path = entry.name.replace(/^[^/]+\/(?=.+)/, "");
    files.push({ path, content });
  }
  if (!files.some((f) => f.path.endsWith(".html"))) {
    throw new Error("ZIP has no HTML file");
  }
  return files;
}
