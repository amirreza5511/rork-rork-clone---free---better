/**
 * AUN Website Design & Engineering Intelligence Sprint — Section 1
 * (Professional Website Project Understanding).
 *
 * Before generating a website, determine the real business type, target
 * audience, purpose, conversion goal, and required integrations from the
 * user's actual words — a real, conservative keyword/phrase model, never a
 * fabricated claim of true business consulting. Builds directly on top of
 * the already-CLOSED `websiteIntelligence.ts` (which decides page/route
 * ARCHITECTURE) by adding the layer above it: WHY this site exists and WHO
 * it's for, so the architecture decision itself is grounded in a real
 * understanding, not a bare keyword match alone.
 */

export type BusinessType =
  | "local-service"
  | "product-brand"
  | "software-product"
  | "professional-services"
  | "creator-personal"
  | "nonprofit-community"
  | "unspecified";

const BUSINESS_TYPE_SIGNALS: { type: BusinessType; re: RegExp }[] = [
  { type: "local-service", re: /\b(restaurant|salon|gym|clinic|dentist|plumber|electrician|contractor|flooring|construction|logistics|moving company|cleaning service)\b/i },
  { type: "product-brand", re: /\b(sell (products|clothing|jewelry|furniture)|online store|shop for|brand (website|site)|e-?commerce)\b/i },
  { type: "software-product", re: /\b(saas|software product|app (for|to)|platform (for|to)|subscription (service|product))\b/i },
  { type: "professional-services", re: /\b(law firm|consulting|agency|accounting firm|real estate (agency|agent)|financial advisor)\b/i },
  { type: "creator-personal", re: /\b(my portfolio|personal (brand|site)|photographer|artist|freelancer|resume site)\b/i },
  { type: "nonprofit-community", re: /\b(non-?profit|charity|community organization|foundation)\b/i },
];

const CONVERSION_GOAL_SIGNALS: { goal: string; re: RegExp }[] = [
  { goal: "book-appointment", re: /\b(book (a|an)|schedule (a|an)|make a reservation|appointment)\b/i },
  { goal: "purchase", re: /\b(buy|purchase|add to cart|checkout)\b/i },
  { goal: "signup-trial", re: /\b(sign ?up|free trial|start (a|my) trial|create (an|your) account)\b/i },
  { goal: "contact-lead", re: /\b(contact us|get a quote|request a (quote|demo)|inquire)\b/i },
  { goal: "subscribe", re: /\b(subscribe|newsletter|join (the|our) waitlist)\b/i },
];

const INTEGRATION_SIGNALS: { name: string; re: RegExp }[] = [
  { name: "payments", re: /\b(stripe|payment|checkout|paypal)\b/i },
  { name: "booking", re: /\b(calendly|booking system|appointment scheduling)\b/i },
  { name: "email", re: /\b(email (list|capture|signup)|newsletter|mailchimp)\b/i },
  { name: "cms", re: /\b(cms|content management|blog (posts|section))\b/i },
  { name: "analytics", re: /\b(analytics|track (visitors|conversions)|google analytics)\b/i },
  { name: "auth", re: /\b(login|sign in|user accounts|authentication)\b/i },
];

export interface WebsiteProjectUnderstanding {
  businessType: BusinessType;
  conversionGoals: string[];
  integrations: string[];
  audienceStated: boolean;
}

/** Real, conservative extraction of the project's business shape from the user's own words. */
export function understandWebsiteProject(userText: string): WebsiteProjectUnderstanding {
  const businessType = BUSINESS_TYPE_SIGNALS.find((s) => s.re.test(userText))?.type ?? "unspecified";
  const conversionGoals = CONVERSION_GOAL_SIGNALS.filter((s) => s.re.test(userText)).map((s) => s.goal);
  const integrations = INTEGRATION_SIGNALS.filter((s) => s.re.test(userText)).map((s) => s.name);
  const audienceStated = /\b(for (small businesses|homeowners|students|professionals|parents|customers)|target audience|our (customers|clients) are)\b/i.test(userText);
  return { businessType, conversionGoals, integrations, audienceStated };
}

export function buildProjectUnderstandingNote(u: WebsiteProjectUnderstanding): string | null {
  if (u.businessType === "unspecified" && u.conversionGoals.length === 0 && u.integrations.length === 0) return null;
  const parts: string[] = [];
  if (u.businessType !== "unspecified") parts.push(`business type: ${u.businessType}`);
  if (u.conversionGoals.length > 0) parts.push(`conversion goal(s): ${u.conversionGoals.join(", ")}`);
  if (u.integrations.length > 0) parts.push(`required integration(s): ${u.integrations.join(", ")}`);
  if (!u.audienceStated) parts.push("target audience not explicitly stated — do not invent one, keep copy broadly appropriate or ask if it materially changes design");
  return `WEBSITE PROJECT UNDERSTANDING: ${parts.join("; ")}. Let this genuinely shape the architecture, content, and design direction — do not default to a generic template regardless of these signals.`;
}
