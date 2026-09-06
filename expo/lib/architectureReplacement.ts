/**
 * Critical UX & Product Intelligence Sprint — Section 2 (Architecture
 * Replacement Engine) + Section 13 (Project Restart Intelligence).
 *
 * When the user rejects the ARCHITECTURE itself ("I don't like this",
 * "this should not be one page", "build a better website", "start over",
 * "this feels cheap") this must stop patching and invalidate the current
 * structure — a full redesign, not another incremental fix layered on top.
 *
 * Deliberately reuses `requirementRevision.ts`'s already-real
 * `buildRedesignDirective`/force-large-plan mechanism for the DOWNSTREAM
 * effect (forcing a real redesign-sized plan) — this module adds the
 * missing UPSTREAM detector: architecture-level rejection phrasing that
 * `feedbackSignals.ts`'s narrower `detectRequirementOverride` does not
 * catch (that one looks for direction-change words like "actually"/
 * "instead", not "I don't like this"/"start over"/"feels cheap").
 */

const ARCHITECTURE_REJECTION_RE = new RegExp(
  [
    "i don'?t like (this|it|what you (built|made|did))",
    "this (should|shouldn'?t) (not )?be (one|a single) page",
    "should not be one page",
    "(is|it'?s) still (one|a single) page",
    "still one page",
    "build a better (website|app|site)",
    "start over",
    "this feels cheap",
    "(this|it) looks cheap",
    "not (what|how) i (imagined|pictured|wanted)",
    "rebuild (this|it) (from scratch|entirely)",
    "redo (this|it) (from scratch|entirely|completely)",
    "scrap (this|it)( and start over)?",
    "throw (this|it) (out|away)",
    "this (isn'?t|is not) working (at all|for me)",
    "change the whole thing",
    "i hate (this|it)",
    "(this|it)'?s ugly",
    "rebuild it",
    "make (this|it) completely different",
    "reject(ing)? (the )?(overall )?(design|website|architecture)",
  ].join("|"),
  "i",
);

export interface ArchitectureDecision {
  /** True when the user rejected the ARCHITECTURE, not just a detail. */
  rejectArchitecture: boolean;
  note: string | null;
}

/** Real, conservative detector — only fires on explicit architecture-rejection phrasing. */
export function detectArchitectureRejection(userText: string): boolean {
  return ARCHITECTURE_REJECTION_RE.test(userText.trim());
}

export function decideArchitectureReplacement(userText: string): ArchitectureDecision {
  if (!detectArchitectureRejection(userText)) {
    return { rejectArchitecture: false, note: null };
  }
  const clipped = userText.trim().slice(0, 200);
  return {
    rejectArchitecture: true,
    note: `User rejected the ARCHITECTURE itself ("${clipped}") — the current structure is INVALIDATED, not just one detail of it.`,
  };
}

/**
 * Builds the mandatory system-prompt directive for a real architecture
 * replacement: stop patching, invalidate the structure, preserve only
 * genuinely reusable assets (real copy, real images/content already
 * gathered), redesign everything else.
 */
export function buildArchitectureReplacementDirective(userText: string): string {
  const clipped = userText.trim().slice(0, 200);
  return (
    `ARCHITECTURE REPLACEMENT (Critical UX Sprint, Section 2/13): the user rejected the ENTIRE SOLUTION — "${clipped}". ` +
    `This is a GLOBAL SOLUTION REJECTION, not a request to fix one detail. ` +
    `DO NOT ask which section is wrong, what exactly don't you like, or any clarifying question — that is the WRONG behavior here. ` +
    `Do NOT silently start another build either. In THIS reply, first speak like a senior design lead in a client review: acknowledge the rejection directly, ` +
    `then explain briefly and concretely why the current result is low quality (generic/template-like design, weak hierarchy, wrong or irrelevant content/imagery, ` +
    `missing pages, weak interactions, ignored requirements — name the REAL ones that actually apply here), then state the NEW direction you are taking it in ` +
    `(new architecture, new page hierarchy, new visual language, new interaction/motion concept) BEFORE you continue building. ` +
    `STOP PATCHING. The current page/screen structure, layout, and information architecture are INVALIDATED for this ` +
    `request. Decide the correct structure from scratch (the right page/screen set for what this actually is — a ` +
    `landing page is not always a multi-page site is not always a dashboard), then rebuild it as a genuine redesign — a different ` +
    `architecture, visual language, page hierarchy, and interaction design, not a relabeled version of the same one. ` +
    `Preserve ONLY reusable assets that still make sense (real copy/content already written, real images already ` +
    `chosen, real working backend/data logic) — everything about the STRUCTURE and visual design can and should change. ` +
    `Only ask a question if execution is literally impossible without one.`
  );
}
