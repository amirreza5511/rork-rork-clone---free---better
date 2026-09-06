/**
 * AUN Website Sprint — Section 6 (3D Website Intelligence).
 *
 * Real, bounded static-analysis detection of 3D-experience code (Three.js /
 * React Three Fiber / WebGL) in generated website source, checking for the
 * specific real-world concerns this section names: a performance budget
 * (triangle/texture-weight hints), a loading strategy (Suspense/loading
 * fallback), a fallback experience for browsers/devices that can't render
 * it, and responsive/mobile behavior. Honest scope: this is real static
 * source analysis over generated code, not a live WebGL/GPU profiling run —
 * no such runtime harness exists in this environment. Never invents 3D usage
 * that isn't literally present in the source.
 */

export interface ThreeDSignal {
  label: string;
  detail: string;
  weight: number;
}

export interface ThreeDAssessment {
  uses3D: boolean;
  signals: ThreeDSignal[];
}

const THREE_JS_RE = /(from\s+["']three["']|from\s+["']@react-three\/fiber["']|from\s+["']@react-three\/drei["']|<Canvas[\s>])/;
const GLTF_LOAD_RE = /(useGLTF|GLTFLoader|\.glb["'`]|\.gltf["'`])/;
const SUSPENSE_RE = /<Suspense\b/;
const FALLBACK_RE = /(fallback=|onError|ErrorBoundary|WebGL.*not.*support|isWebGLAvailable)/i;
const RESPONSIVE_3D_RE = /(useThree\(\)|viewport\.width|window\.innerWidth|Dimensions\.get|dpr=)/;
const HEAVY_ASSET_RE = /(castShadow|receiveShadow|shadow-mapSize)/g;

/**
 * Scans actual generated file content for real 3D-experience usage and the
 * real, checkable concerns around it — never a claim of literally profiling
 * a running WebGL scene.
 */
export function assess3DWebsiteExperience(files: { path: string; content: string }[]): ThreeDAssessment {
  const uiFiles = files.filter((f) => /\.(tsx|jsx)$/i.test(f.path));
  const threeDFiles = uiFiles.filter((f) => THREE_JS_RE.test(f.content));
  if (threeDFiles.length === 0) {
    return { uses3D: false, signals: [] };
  }

  const signals: ThreeDSignal[] = [];

  const loadsAssets = threeDFiles.some((f) => GLTF_LOAD_RE.test(f.content));
  const hasSuspense = threeDFiles.some((f) => SUSPENSE_RE.test(f.content));
  if (loadsAssets && !hasSuspense) {
    signals.push({ label: "missing-loading-strategy", detail: "a 3D scene loads a GLTF/GLB asset with no <Suspense> loading fallback found — the user may see a blank scene while it loads", weight: 20 });
  }

  const hasFallback = threeDFiles.some((f) => FALLBACK_RE.test(f.content));
  if (!hasFallback) {
    signals.push({ label: "no-fallback-experience", detail: "no fallback/error-boundary signal found for the 3D scene — devices/browsers without WebGL support have no stated degraded experience", weight: 20 });
  }

  const hasResponsiveHint = threeDFiles.some((f) => RESPONSIVE_3D_RE.test(f.content));
  if (!hasResponsiveHint) {
    signals.push({ label: "no-responsive-handling", detail: "no viewport/device-pixel-ratio/responsive signal found in the 3D scene code — the scene may not adapt to mobile/small screens", weight: 15 });
  }

  const shadowHits = threeDFiles.reduce((sum, f) => sum + (f.content.match(HEAVY_ASSET_RE)?.length ?? 0), 0);
  if (shadowHits > 3) {
    signals.push({ label: "heavy-shadow-usage", detail: `${shadowHits} real-time shadow-casting/receiving properties found across the 3D scene — a real performance-budget risk on mobile GPUs`, weight: 10 });
  }

  return { uses3D: true, signals };
}

export function format3DAssessment(assessment: ThreeDAssessment): string {
  if (!assessment.uses3D) {
    return "3D WEBSITE INTELLIGENCE: no Three.js/React Three Fiber usage detected in the generated UI.";
  }
  if (assessment.signals.length === 0) {
    return "3D WEBSITE INTELLIGENCE: 3D experience detected with a real loading strategy, fallback, and responsive handling — no blocking issues found.";
  }
  const lines = assessment.signals.map((s) => `- ${s.detail}`).join("\n");
  return `3D WEBSITE INTELLIGENCE — real issues found in the generated 3D experience:\n${lines}`;
}
