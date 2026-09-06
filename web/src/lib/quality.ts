/**
 * Preview & quality overhaul (Phase 21):
 * - DESIGN_SYSTEM_BLOCK: "wow by default" design rules injected into every build
 * - LIBRARY_CATALOG: big curated list of free CDN libraries the AI wires correctly
 * - validateCdnUrls: flags unknown/invented CDN hosts before the preview loads
 */

export interface LibraryEntry {
  category: string;
  name: string;
  what: string;
  url: string;
  hint?: string;
}

export const LIBRARY_CATALOG: LibraryEntry[] = [
  { category: "Charts & data", name: "Chart.js", what: "Bar/line/pie/doughnut charts", url: "https://cdn.jsdelivr.net/npm/chart.js", hint: "new Chart(canvas, {type, data, options})" },
  { category: "Charts & data", name: "ApexCharts", what: "Interactive dashboards, sparklines, heatmaps", url: "https://cdn.jsdelivr.net/npm/apexcharts", hint: "new ApexCharts(el, options).render()" },
  { category: "Maps", name: "Leaflet", what: "Interactive maps with markers/popups (free OSM tiles)", url: "https://unpkg.com/leaflet@1.9.4/dist/leaflet.js", hint: "also include https://unpkg.com/leaflet@1.9.4/dist/leaflet.css ; tiles: https://tile.openstreetmap.org/{z}/{x}/{y}.png" },
  { category: "3D", name: "three.js", what: "Real 3D scenes, models, WebGL", url: "https://cdn.jsdelivr.net/npm/three@0.160.0/build/three.module.js", hint: "load as ES module via importmap; addons at https://cdn.jsdelivr.net/npm/three@0.160.0/examples/jsm/ — GLTFLoader/OrbitControls only, NEVER EffectComposer/postprocessing (version-fragile, causes 'is not a constructor' crashes)" },
  { category: "Animation", name: "GSAP", what: "Timeline animations, scroll effects", url: "https://cdn.jsdelivr.net/npm/gsap@3/dist/gsap.min.js", hint: "ScrollTrigger: https://cdn.jsdelivr.net/npm/gsap@3/dist/ScrollTrigger.min.js" },
  { category: "Animation", name: "anime.js", what: "Lightweight property animations", url: "https://cdn.jsdelivr.net/npm/animejs@3/lib/anime.min.js" },
  { category: "Animation", name: "canvas-confetti", what: "Celebration confetti bursts", url: "https://cdn.jsdelivr.net/npm/canvas-confetti@1/dist/confetti.browser.min.js" },
  { category: "UI & icons", name: "Lucide", what: "Beautiful icon set", url: "https://cdn.jsdelivr.net/npm/lucide@latest", hint: "call lucide.createIcons() after DOM ready; or inline SVG" },
  { category: "UI & icons", name: "Swiper", what: "Touch sliders/carousels", url: "https://cdn.jsdelivr.net/npm/swiper@11/swiper-bundle.min.js", hint: "css: https://cdn.jsdelivr.net/npm/swiper@11/swiper-bundle.min.css" },
  { category: "UI & icons", name: "AOS", what: "Animate-on-scroll for landing pages", url: "https://unpkg.com/aos@2.3.4/dist/aos.js", hint: "css: https://unpkg.com/aos@2.3.4/dist/aos.css ; AOS.init()" },
  { category: "Drag & drop", name: "SortableJS", what: "Drag-and-drop lists, kanban boards", url: "https://cdn.jsdelivr.net/npm/sortablejs@1/Sortable.min.js", hint: "new Sortable(el, {animation:150})" },
  { category: "Editors & text", name: "Quill", what: "Rich text editor", url: "https://cdn.jsdelivr.net/npm/quill@2/dist/quill.js", hint: "css: https://cdn.jsdelivr.net/npm/quill@2/dist/quill.snow.css" },
  { category: "Editors & text", name: "marked", what: "Markdown → HTML", url: "https://cdn.jsdelivr.net/npm/marked/marked.min.js" },
  { category: "Editors & text", name: "DOMPurify", what: "Sanitize HTML (use with marked)", url: "https://cdn.jsdelivr.net/npm/dompurify@3/dist/purify.min.js" },
  { category: "Dates & forms", name: "Day.js", what: "Date parsing/formatting", url: "https://cdn.jsdelivr.net/npm/dayjs@1/dayjs.min.js" },
  { category: "Dates & forms", name: "flatpickr", what: "Date/time picker", url: "https://cdn.jsdelivr.net/npm/flatpickr", hint: "css: https://cdn.jsdelivr.net/npm/flatpickr/dist/flatpickr.min.css" },
  { category: "Audio", name: "Tone.js", what: "Synths, music, game audio", url: "https://cdn.jsdelivr.net/npm/tone@14/build/Tone.js", hint: "start audio after a user click: await Tone.start()" },
  { category: "Audio", name: "Howler.js", what: "Audio playback (files, sprites)", url: "https://cdn.jsdelivr.net/npm/howler@2/dist/howler.min.js" },
  { category: "Files & export", name: "jsPDF", what: "Generate PDFs client-side", url: "https://cdn.jsdelivr.net/npm/jspdf@2/dist/jspdf.umd.min.js", hint: "const doc = new jspdf.jsPDF()" },
  { category: "Files & export", name: "html2canvas", what: "Screenshot DOM to image", url: "https://cdn.jsdelivr.net/npm/html2canvas@1/dist/html2canvas.min.js" },
  { category: "Camera & QR", name: "html5-qrcode", what: "QR/barcode scanning via camera", url: "https://unpkg.com/html5-qrcode@2.3.8/html5-qrcode.min.js" },
  { category: "Camera & QR", name: "qrcode (generator)", what: "Generate QR codes", url: "https://cdn.jsdelivr.net/npm/qrcode@1/build/qrcode.min.js", hint: "QRCode.toCanvas(canvas, text)" },
  { category: "Charts & data", name: "D3", what: "Custom data visualizations, force graphs, custom charts", url: "https://cdn.jsdelivr.net/npm/d3@7/dist/d3.min.js" },
  { category: "3D", name: "model-viewer", what: "Drop-in 3D model (GLB) viewer with orbit controls", url: "https://cdn.jsdelivr.net/npm/@google/model-viewer@3/dist/model-viewer.min.js", hint: "load as module; then <model-viewer src=\"...glb\" camera-controls auto-rotate>" },
  { category: "Games & physics", name: "Matter.js", what: "2D physics engine (gravity, collisions, ragdolls)", url: "https://cdn.jsdelivr.net/npm/matter-js@0.19.0/build/matter.min.js" },
  { category: "Games & physics", name: "PixiJS", what: "Fast 2D WebGL renderer for games and effects", url: "https://cdn.jsdelivr.net/npm/pixi.js@7/dist/pixi.min.js" },
  { category: "Games & physics", name: "p5.js", what: "Creative coding, generative art, sketches", url: "https://cdn.jsdelivr.net/npm/p5@1/lib/p5.min.js" },
  { category: "Backgrounds", name: "tsparticles", what: "Particle backgrounds (stars, links, snow)", url: "https://cdn.jsdelivr.net/npm/tsparticles@2/tsparticles.bundle.min.js", hint: "tsParticles.load('id', options)" },
  { category: "Text effects", name: "Typed.js", what: "Typewriter text animations", url: "https://cdn.jsdelivr.net/npm/typed.js@2/dist/typed.umd.js", hint: "new Typed('#el', {strings:[...], typeSpeed:40})" },
  { category: "UI & icons", name: "Splide", what: "Lightweight accessible slider/carousel", url: "https://cdn.jsdelivr.net/npm/@splidejs/splide@4/dist/js/splide.min.js", hint: "css: https://cdn.jsdelivr.net/npm/@splidejs/splide@4/dist/css/splide.min.css" },
  { category: "Editors & text", name: "highlight.js", what: "Syntax highlighting for code blocks", url: "https://cdnjs.cloudflare.com/ajax/libs/highlight.js/11.9.0/highlight.min.js", hint: "css: https://cdnjs.cloudflare.com/ajax/libs/highlight.js/11.9.0/styles/atom-one-dark.min.css ; hljs.highlightAll()" },
  { category: "Search & data", name: "Fuse.js", what: "Fuzzy client-side search", url: "https://cdn.jsdelivr.net/npm/fuse.js@7/dist/fuse.min.js", hint: "new Fuse(list, {keys:['name']})" },
  { category: "Search & data", name: "PapaParse", what: "CSV parsing/export", url: "https://cdn.jsdelivr.net/npm/papaparse@5/papaparse.min.js" },
  { category: "Files & export", name: "SheetJS (xlsx)", what: "Read/write Excel files", url: "https://cdn.jsdelivr.net/npm/xlsx@0.18.5/dist/xlsx.full.min.js" },
  { category: "Files & export", name: "JSZip", what: "Create/read ZIP files in the browser", url: "https://cdn.jsdelivr.net/npm/jszip@3/dist/jszip.min.js" },
  { category: "Calendar", name: "FullCalendar", what: "Full event calendar (month/week/day views)", url: "https://cdn.jsdelivr.net/npm/fullcalendar@6.1.11/index.global.min.js", hint: "new FullCalendar.Calendar(el, {initialView:'dayGridMonth'})" },
  { category: "Storage", name: "localForage", what: "IndexedDB storage with a simple async API (bigger than localStorage)", url: "https://cdn.jsdelivr.net/npm/localforage@1/dist/localforage.min.js" },
  { category: "Drawing", name: "Rough.js", what: "Hand-drawn / sketchy style shapes", url: "https://cdn.jsdelivr.net/npm/roughjs@4/bundled/rough.js" },
];

/** Compact catalog block for the system prompt. */
export function libraryPromptBlock(): string {
  const byCat = new Map<string, LibraryEntry[]>();
  for (const lib of LIBRARY_CATALOG) {
    const list = byCat.get(lib.category) ?? [];
    list.push(lib);
    byCat.set(lib.category, list);
  }
  return [...byCat.entries()]
    .map(([cat, libs]) => `  ${cat}: ${libs.map((l) => `${l.name} — ${l.url}${l.hint ? ` (${l.hint})` : ""}`).join(" | ")}`)
    .join("\n");
}

/** "Wow by default" design system rules injected into every build. */
export const DESIGN_SYSTEM_BLOCK = `Design system — every app must look intentionally designed ("wow by default") unless the user asks for a specific style:
- Typography scale: one display font moment (a large expressive heading), body 15-16px with 1.6 line-height, small labels 11-12px uppercase with letter-spacing. Use a Google Font that fits the app's personality.
- Spacing rhythm: consistent 8px-based spacing (8/16/24/40); generous padding inside cards (20-24px); never cramped edges — main content gets 16-24px side padding.
- Color: pick a cohesive palette PER APP (derive 1 dominant hue + 1 sharp accent + neutrals from it) instead of always the same colors. Dark theme by default with real depth: layered surface tones (background → card → raised card), not flat one-color panels.
- Depth & polish: subtle borders (1px, low-opacity white), soft large shadows on raised elements, 12-16px border radius, gradient or glow accents used sparingly on ONE hero element.
- Micro-interactions: every interactive element has :hover and :active states (transform scale 0.97-1.02, color shifts, 150-250ms ease transitions); list items animate in with small staggered fades; success actions get a satisfying pulse/checkmark moment.
- States: real empty states (icon + one friendly line + call-to-action), loading states (skeletons or spinners), and error states — never a blank area.
- Responsive: works from 360px phones to desktop — flexible grids (auto-fit minmax), no fixed widths that overflow, touch targets ≥ 44px.
- Quality gate self-check before finishing: responsive? empty states? loading states? keyboard works where natural? every button wired? looks designed, not default-HTML?

Signature pattern library — pick 1-2 that fit the app (never all at once) to give it a premium, hand-crafted feel:
- Animated hero: oversized display text with a gradient or animated clip-path reveal; a slow-moving radial-gradient "aurora" or grain background layer behind it.
- Shader-style backgrounds without WebGL: layered CSS gradients animated via @keyframes on background-position, or a lightweight canvas noise/particle field (<80 lines, requestAnimationFrame, respects prefers-reduced-motion).
- Scroll effects: IntersectionObserver reveals (fade+rise, staggered children), a scroll progress bar, and one parallax layer max; sticky section headers where content is long.
- Carousels/marquees: CSS-only infinite marquee for logos/tags (duplicated track + translateX keyframes); Swiper from the CDN list only when real touch carousels are needed.
- Hover-reactive cards: subtle 3D tilt following the cursor (transform: rotateX/rotateY from mousemove, max 6deg) with a moving specular highlight; scale+shadow lift as the cheap fallback.
- Animated numbers/progress: count-up on reveal for stats; ring or bar progress animated with stroke-dashoffset/width transitions.
- Text effects: typewriter or word-by-word stagger for one key headline; gradient text (background-clip: text) on the single most important phrase only.
- Buttons with presence: one primary CTA gets a glow/gradient border or shine sweep on hover; all others stay quiet — hierarchy over noise.`;

/* ------------------------------------------------------------------ */
/* CDN validator                                                       */
/* ------------------------------------------------------------------ */

const TRUSTED_HOSTS = [
  "cdn.jsdelivr.net",
  "unpkg.com",
  "cdnjs.cloudflare.com",
  "fonts.googleapis.com",
  "fonts.gstatic.com",
  "raw.githubusercontent.com",
  "tile.openstreetmap.org",
  "picsum.photos",
  "images.unsplash.com",
  "upload.wikimedia.org",
  "api.open-meteo.com",
  "geocoding-api.open-meteo.com",
];

/**
 * Scans project files for external script/link URLs and returns warnings for
 * hosts outside the trusted list — catches invented CDN URLs before the
 * preview white-screens on them.
 */
export function validateCdnUrls(files: { path: string; content: string }[]): string[] {
  const warnings: string[] = [];
  const seen = new Set<string>();
  const urlRe = /(?:src|href)=["'](https?:\/\/[^"']+)["']/gi;
  for (const file of files) {
    if (!/\.(html|js)$/.test(file.path)) continue;
    let m: RegExpExecArray | null;
    while ((m = urlRe.exec(file.content)) !== null) {
      const url = m[1];
      if (seen.has(url)) continue;
      seen.add(url);
      try {
        const host = new URL(url).hostname;
        const trusted = TRUSTED_HOSTS.some((t) => host === t || host.endsWith(`.${t}`));
        const isAsset = /\.(png|jpe?g|gif|webp|svg|mp3|ogg|wav|mp4|glb|ico|woff2?)(\?|$)/i.test(url);
        if (!trusted && !isAsset && /\.(js|css)(\?|$)|jsdelivr|unpkg|cdn/i.test(url)) {
          warnings.push(`Unrecognized CDN "${host}" in ${file.path}: ${url.slice(0, 120)} — may be an invented URL that 404s.`);
        }
      } catch {
        warnings.push(`Malformed URL in ${file.path}: ${url.slice(0, 100)}`);
      }
    }
  }
  return warnings.slice(0, 5);
}
