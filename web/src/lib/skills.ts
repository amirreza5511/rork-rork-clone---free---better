/** Custom skills — reusable instruction packs the AI follows on every build. */

const STORAGE_KEY = "aun.skills.v1";

export interface Skill {
  id: string;
  name: string;
  emoji: string;
  instructions: string;
  enabled: boolean;
  builtIn: boolean;
  createdAt: number;
}

const STARTER_SKILLS: Omit<Skill, "createdAt">[] = [
  {
    id: "skill-persian-ui",
    name: "Persian UI",
    emoji: "🇮🇷",
    enabled: false,
    builtIn: true,
    instructions:
      'All UI text in Persian (Farsi). Set dir="rtl" and lang="fa" on <html>. Load the Vazirmatn font from CDN (https://cdn.jsdelivr.net/gh/rastikerdar/vazirmatn@v33.003/Vazirmatn-font-face.css) and use it everywhere. Use Persian digits where natural. Mirror layouts for RTL (nav, icons, paddings).',
  },
  {
    id: "skill-minimal-design",
    name: "Minimal Design System",
    emoji: "⬜",
    enabled: false,
    builtIn: true,
    instructions:
      "Ultra-minimal aesthetic: generous whitespace, max 2 colors + neutrals, no gradients, no shadows heavier than subtle, system-ui font, thin 1px borders, small uppercase labels with letter-spacing. Motion limited to 150ms opacity/transform fades.",
  },
  {
    id: "skill-game-juice",
    name: "Game Juice",
    emoji: "🕹️",
    enabled: false,
    builtIn: true,
    instructions:
      "When building games: add screen shake on impacts, particle bursts on scoring, squash-and-stretch on jumps/bounces, floating score text, combo counters, sound effects via WebAudio oscillator beeps (no external audio files), pause on tab blur, and a satisfying game-over screen with best-score persistence.",
  },
  {
    id: "skill-data-viz",
    name: "Data Visualization",
    emoji: "📊",
    enabled: false,
    builtIn: true,
    instructions:
      "For any app showing numbers over time or categories, include charts using Chart.js from CDN (https://cdn.jsdelivr.net/npm/chart.js@4). Dark-themed charts with the app accent colors, tooltips enabled, animated on load, responsive: true, maintainAspectRatio: false in a fixed-height container.",
  },
  {
    id: "skill-landing-pro",
    name: "Landing Page Pro",
    emoji: "\u{1F680}",
    enabled: false,
    builtIn: true,
    instructions:
      "For landing pages: hero with a bold display font (Google Fonts: Space Grotesk or Sora) and a one-line value prop; sticky nav that gains a blurred background on scroll; sections — features grid (3 cards with icons), social proof, pricing (3 tiers, middle highlighted), FAQ accordion, big final CTA; scroll-reveal animations via IntersectionObserver; smooth-scroll anchor links; generous vertical rhythm (>=96px between sections).",
  },
  {
    id: "skill-3d-website",
    name: "3D Website (three.js)",
    emoji: "\u{1F9CA}",
    enabled: false,
    builtIn: true,
    instructions:
      "IMPORTANT: this skill only applies to a 3D visualizer/experience/game that IS the app. If the user asked for a company/business marketing website, build the full marketing site first (hero, about, services, gallery, testimonials, contact) and add the 3D scene as ONE embedded feature section, never full-page. Build real three.js 3D scenes: import three@0.160.0 via ES module importmap from jsdelivr (and three/addons ONLY for GLTFLoader/OrbitControls — NEVER EffectComposer/RenderPass/UnrealBloomPass/postprocessing, they are version-fragile and cause 'is not a constructor' crashes; render with a plain renderer.render(scene, camera) call). Scene must have: ambient + directional light, fog matching the background, an animated centerpiece (rotating mesh group or a loaded free Khronos GLB like DamagedHelmet), subtle camera drift tied to mouse position, and scroll-linked animation for content sections. Handle resize. Keep draw calls low; requestAnimationFrame loop with delta time.",
  },
  {
    id: "skill-portfolio",
    name: "Portfolio Site",
    emoji: "\u{1F4BC}",
    enabled: false,
    builtIn: true,
    instructions:
      "Portfolio sites: strong typographic hero with the person's name oversized; projects as a hover-reactive grid (image via picsum or search_free_images, title, tags); about section with a short bio; contact section with mailto link and social icons (inline SVG); subtle page-load stagger animation; light/dark toggle persisted in localStorage.",
  },
  {
    id: "skill-keep-it-simple",
    name: "Keep It Simple (Ponytail)",
    emoji: "✂",
    enabled: false,
    builtIn: true,
    instructions:
      "Prefer the simplest solution that fully works: plain HTML/CSS/JS before any library; a CDN library ONLY when it saves >100 lines or provides something impractical to hand-roll (charts, maps, 3D). No build tools or frameworks for simple apps. Shorter code that does the same job wins. Add an honest note in commentary when you deliberately skipped a library and why. Honest limit: token savings are estimates, never guaranteed numbers.",
  },
  {
    id: "skill-code-video",
    name: "Programmatic Video (Remotion-style)",
    emoji: "🎬",
    enabled: false,
    builtIn: true,
    instructions:
      "For video/animation content requests, build code-driven motion graphics: a full-screen <canvas> render loop driven by a global time t (seconds); scenes as functions composed on a timeline (switch on t); easing helpers (easeInOut, spring); kinetic typography (text sliding/scaling/masking per beat); progress bar with play/pause/restart and a scrub slider; an 'Export frames' button capturing canvas.toDataURL per frame at 30fps. Every animation must be deterministic from t so scrubbing works.",
  },
  {
    id: "skill-shop",
    name: "Shop / E-commerce",
    emoji: "\u{1F6CD}\u{FE0F}",
    enabled: false,
    builtIn: true,
    instructions:
      "Shops: product grid with image (picsum/search_free_images), name, price; category filter chips; product detail view; cart drawer with quantity controls, subtotal and a checkout button; cart persisted in localStorage; empty-cart state; toast feedback on add-to-cart; prices formatted with Intl.NumberFormat.",
  },
];

export function loadSkills(): Skill[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const existing = JSON.parse(raw) as Skill[];
      // Seed any newly added built-in skills for users who already have stored skills.
      const known = new Set(existing.map((s) => s.id));
      const missing = STARTER_SKILLS.filter((s) => !known.has(s.id)).map((s) => ({
        ...s,
        createdAt: Date.now(),
      }));
      if (missing.length > 0) {
        const merged = [...existing, ...missing];
        saveSkills(merged);
        return merged;
      }
      return existing;
    }
  } catch (err) {
    console.error("[skills] load failed", err);
  }
  const seeded = STARTER_SKILLS.map((s) => ({ ...s, createdAt: Date.now() }));
  saveSkills(seeded);
  return seeded;
}

export function saveSkills(skills: Skill[]): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(skills));
  } catch (err) {
    console.error("[skills] persist failed", err);
  }
}

/** Instruction texts of currently enabled skills. */
export function activeSkillTexts(): { name: string; instructions: string }[] {
  return loadSkills()
    .filter((s) => s.enabled)
    .map((s) => ({ name: s.name, instructions: s.instructions }));
}

/**
 * Request-text triggers for the built-in skills.
 *
 * Why this exists: every built-in skill ships with `enabled: false`, and
 * `activeSkillTexts()` only returns ENABLED skills. So a user asking for a
 * "3D animated multi-page site" received NONE of the three.js instructions
 * unless they first found the Skills page and flipped a toggle they never knew
 * existed. The capability was fully built and simply never fired -- real
 * infrastructure with no wire to the output.
 *
 * Patterns include Finglish/Persian spellings because real requests arrive that
 * way ("3d move dashte bashe", "forushgah", "bazi").
 */
const SKILL_TRIGGERS: { id: string; pattern: RegExp }[] = [
  { id: "skill-3d-website", pattern: /(\b3\s?-?d\b|three\s?\.?js|webgl|\u0633\u0647\u200c?\u0628\u0639\u062f\u06cc)/i },
  { id: "skill-landing-pro", pattern: /(landing|lending\s?page|hero\s?section|marketing\s?site|\u0644\u0646\u062f\u06cc\u0646\u06af)/i },
  { id: "skill-persian-ui", pattern: /(persian|farsi|\brtl\b|\u0641\u0627\u0631\u0633\u06cc)/i },
  { id: "skill-portfolio", pattern: /(portfolio|resume\s?site|\u067e\u0648\u0631\u062a\u0641\u0648\u0644\u06cc\u0648)/i },
  { id: "skill-shop", pattern: /(\bshop\b|\bstore\b|e-?commerce|\bcart\b|checkout|forushgah|\u0641\u0631\u0648\u0634\u06af\u0627\u0647)/i },
  { id: "skill-data-viz", pattern: /(\bchart|\bgraph\b|dashboard|analytics|nemudar|\u0646\u0645\u0648\u062f\u0627\u0631|\u062f\u0627\u0634\u0628\u0648\u0631\u062f)/i },
  { id: "skill-game-juice", pattern: /(\bgame\b|arcade|platformer|\bbazi\b|\u0628\u0627\u0632\u06cc)/i },
  { id: "skill-code-video", pattern: /(\bvideo\b|motion\s?graphics|title\s?sequence|\u0648\u06cc\u062f\u0626\u0648)/i },
];

/**
 * Skills that genuinely apply to THIS request: the ones the user enabled, plus
 * the built-in ones whose subject the request actually names. Deduped by id,
 * user-enabled first so an explicit toggle always outranks an auto-match.
 */
export function skillTextsForRequest(requestText: string): { name: string; instructions: string }[] {
  const all = loadSkills();
  const chosen: Skill[] = all.filter((s) => s.enabled);
  const seen = new Set<string>(chosen.map((s) => s.id));
  if (requestText.trim().length > 0) {
    for (const trigger of SKILL_TRIGGERS) {
      if (seen.has(trigger.id) || !trigger.pattern.test(requestText)) continue;
      const skill = all.find((s) => s.id === trigger.id);
      if (skill) {
        chosen.push(skill);
        seen.add(skill.id);
      }
    }
  }
  return chosen.map((s) => ({ name: s.name, instructions: s.instructions }));
}

/**
 * Honest inventory of what AUN can actually apply, used to ground the chat
 * prompt. Without a factual list in context, the model answered "what skills do
 * you have?" by inventing capability names that exist nowhere in this codebase.
 */
export function skillInventory(): { name: string; enabled: boolean }[] {
  return loadSkills().map((s) => ({ name: s.name, enabled: s.enabled }));
}
