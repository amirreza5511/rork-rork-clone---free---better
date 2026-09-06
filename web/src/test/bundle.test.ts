/**
 * Regression tests for the blank-preview bug: multi-folder builds referenced
 * scripts/styles the bundler couldn't resolve, type="module" was dropped when
 * inlining (SyntaxError → white screen), and Node projects rendered a silent
 * empty iframe. These pin the fixed bundling behavior.
 */
import { describe, expect, it } from "vitest";

import { bundleFiles, previewFallbackDoc } from "@/lib/bundle";
import type { ProjectFile } from "@/lib/types";

describe("bundleFiles: path resolution (the blank-preview bug)", () => {
  it("inlines root-level refs exactly as before", () => {
    const files: ProjectFile[] = [
      { path: "index.html", content: `<html><head><link rel="stylesheet" href="styles.css"></head><body><script src="app.js"></script></body></html>` },
      { path: "styles.css", content: "body{color:red}" },
      { path: "app.js", content: "console.log('hi')" },
    ];
    const out = bundleFiles(files);
    expect(out).toContain("body{color:red}");
    expect(out).toContain("console.log('hi')");
    expect(out).not.toContain('src="app.js"');
  });

  it("resolves subfolder refs like js/game.js and css/theme.css", () => {
    const files: ProjectFile[] = [
      { path: "index.html", content: `<html><head><link rel="stylesheet" href="css/theme.css"></head><body><script src="js/game.js"></script></body></html>` },
      { path: "css/theme.css", content: ".t{--x:1}" },
      { path: "js/game.js", content: "window.Game={}" },
    ];
    const out = bundleFiles(files);
    expect(out).toContain(".t{--x:1}");
    expect(out).toContain("window.Game={}");
  });

  it("resolves ./ prefixed and query-string refs", () => {
    const files: ProjectFile[] = [
      { path: "index.html", content: `<html><body><script src="./js/app.js?v=2"></script></body></html>` },
      { path: "js/app.js", content: "var ok=1" },
    ];
    expect(bundleFiles(files)).toContain("var ok=1");
  });

  it("resolves refs relative to an html file living in a subfolder (public/)", () => {
    const files: ProjectFile[] = [
      { path: "public/index.html", content: `<html><head><link rel="stylesheet" href="styles.css"></head><body><script src="app.js"></script></body></html>` },
      { path: "public/styles.css", content: ".pub{}" },
      { path: "public/app.js", content: "var pub=1" },
    ];
    const out = bundleFiles(files);
    expect(out).toContain(".pub{}");
    expect(out).toContain("var pub=1");
  });

  it("normalizes ../ segments", () => {
    const files: ProjectFile[] = [
      { path: "pages/index.html", content: `<html><body><script src="../js/app.js"></script></body></html>` },
      { path: "js/app.js", content: "var up=1" },
    ];
    expect(bundleFiles(files)).toContain("var up=1");
  });

  it("rescues a unique-basename path slip (src=\"app.js\" but file is js/app.js)", () => {
    const files: ProjectFile[] = [
      { path: "index.html", content: `<html><body><script src="app.js"></script></body></html>` },
      { path: "js/app.js", content: "var slipped=1" },
    ];
    expect(bundleFiles(files)).toContain("var slipped=1");
  });

  it("does NOT basename-rescue when the name is ambiguous", () => {
    const files: ProjectFile[] = [
      { path: "index.html", content: `<html><body><script src="app.js"></script></body></html>` },
      { path: "js/app.js", content: "var a=1" },
      { path: "lib/app.js", content: "var b=2" },
    ];
    expect(bundleFiles(files)).toContain('src="app.js"');
  });

  it("leaves CDN URLs untouched", () => {
    const files: ProjectFile[] = [
      { path: "index.html", content: `<html><body><script src="https://cdn.example.com/lib.js"></script></body></html>` },
    ];
    expect(bundleFiles(files)).toContain('src="https://cdn.example.com/lib.js"');
  });
});

describe("bundleFiles: type=\"module\" preservation (SyntaxError → white screen)", () => {
  it("keeps type=\"module\" on inlined module scripts", () => {
    const files: ProjectFile[] = [
      { path: "index.html", content: `<html><body><script type="module" src="main.js"></script></body></html>` },
      { path: "main.js", content: "import * as x from 'https://cdn.example.com/x.js'" },
    ];
    const out = bundleFiles(files);
    expect(out).toContain('<script type="module">');
    expect(out).toContain("import * as x");
  });

  it("classic scripts stay classic (no module attribute added)", () => {
    const files: ProjectFile[] = [
      { path: "index.html", content: `<html><body><script src="app.js"></script></body></html>` },
      { path: "app.js", content: "var plain=1" },
    ];
    const out = bundleFiles(files);
    expect(out).toContain("<script>\nvar plain=1");
  });
});

describe("previewFallbackDoc: honest message instead of a silent blank iframe", () => {
  it("empty project → empty string (starter placeholder handles that case)", () => {
    expect(previewFallbackDoc([])).toBe("");
  });

  it("Node project without html → explains the Node sandbox button", () => {
    const files: ProjectFile[] = [
      { path: "package.json", content: "{}" },
      { path: "server.js", content: "require('http')" },
    ];
    const doc = previewFallbackDoc(files);
    expect(doc).toContain("Node.js backend project");
    expect(doc).toContain("Node sandbox");
    expect(doc).toContain("server.js");
  });

  it("files but no index.html → says exactly what is missing", () => {
    const files: ProjectFile[] = [{ path: "app.js", content: "var x=1" }];
    const doc = previewFallbackDoc(files);
    expect(doc).toContain("No index.html");
  });

  it("Node project WITH public/index.html renders normally — fallback not needed", () => {
    const files: ProjectFile[] = [
      { path: "package.json", content: "{}" },
      { path: "public/index.html", content: "<html><body><h1>App</h1></body></html>" },
    ];
    expect(bundleFiles(files)).toContain("<h1>App</h1>");
  });
});
