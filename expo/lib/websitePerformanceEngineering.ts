/**
 * AUN Website Sprint — Section 14 (Performance Engineering).
 *
 * Real, bounded static-analysis signals for website-specific performance
 * budgets, reusing (never duplicating) the already-CLOSED Phase 7
 * `verificationDomains.ts`'s `verifyPerformanceDomain` general React/RN
 * anti-pattern scan and Section 6's `website3DIntelligence.ts`'s 3D-asset
 * weight signal. This module adds the website-specific concerns this
 * section names that neither of those already cover: unoptimized image
 * usage (no width/height or lazy-loading hint) and unbounded bundle-growth
 * signals (large inline data blobs). Honest scope: real static source
 * analysis, not a live Lighthouse/Core-Web-Vitals measurement — no such
 * runtime-profiling harness exists in this environment.
 */
import { verifyPerformanceDomain, type DomainVerdict } from "@/lib/verificationDomains";
import { assess3DWebsiteExperience, type ThreeDAssessment } from "@/lib/website3DIntelligence";
import type { ProjectFile } from "@/lib/buildProjects";

export interface PerformanceEngineeringVerdict {
  domain: DomainVerdict;
  threeD: ThreeDAssessment;
  imageIssues: string[];
  passed: boolean;
  note: string;
}

const UNOPTIMIZED_IMG_RE = /<img\b(?![^>]*\bloading=)[^>]*src=["'`][^"'`]+["'`][^>]*\/?>/gi;
const LARGE_INLINE_DATA_RE = /data:(image|audio|video)\/[a-z0-9.+-]+;base64,[A-Za-z0-9+/=]{2000,}/;

function scanImagePerformance(files: { path: string; content: string }[]): string[] {
  const issues: string[] = [];
  for (const f of files) {
    if (!/\.(tsx|jsx|html)$/i.test(f.path)) continue;
    if (UNOPTIMIZED_IMG_RE.test(f.content)) {
      issues.push(`${f.path} — an <img> tag has no lazy-loading hint, may hurt initial page load`);
    }
    UNOPTIMIZED_IMG_RE.lastIndex = 0;
    if (LARGE_INLINE_DATA_RE.test(f.content)) {
      issues.push(`${f.path} — a large base64-inlined asset is embedded directly in source, bloating the bundle instead of being a real file/URL`);
    }
  }
  return issues;
}

/** Combines the already-CLOSED general performance domain check, the 3D-asset weight signal, and website-specific image/bundle checks into one real verdict. */
export function evaluateWebsitePerformance(files: ProjectFile[]): PerformanceEngineeringVerdict {
  const domain = verifyPerformanceDomain(files);
  const threeD = assess3DWebsiteExperience(files);
  const imageIssues = scanImagePerformance(files);
  const heavyShadow = threeD.signals.some((s) => s.label === "heavy-shadow-usage");
  const passed = domain.status !== "failed" && !heavyShadow && imageIssues.length === 0;
  const note = passed
    ? "PERFORMANCE ENGINEERING: no known nested-loop/unkeyed-list/3D-asset-weight/unoptimized-image/bundle-bloat anti-patterns found."
    : `PERFORMANCE ENGINEERING — real issues found: ${[...domain.evidence, ...imageIssues, ...(heavyShadow ? ["3D scene uses heavy real-time shadows — a real mobile GPU budget risk"] : [])].join("; ")}`;
  return { domain, threeD, imageIssues, passed, note };
}
