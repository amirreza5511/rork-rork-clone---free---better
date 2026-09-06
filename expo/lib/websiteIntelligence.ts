/**
 * Critical UX & Product Intelligence Sprint — Section 4 (Website
 * Intelligence).
 *
 * For website-shaped requests, understand which real structure the site
 * should have (landing page, corporate site, portfolio, marketplace,
 * dashboard, e-commerce, SaaS, knowledge base, documentation, booking
 * platform) instead of defaulting everything into one page. A real,
 * conservative keyword classifier — never forces a guess when the request
 * genuinely doesn't say enough, in which case it stays "unclassified" and
 * the model is told to ask/decide rather than default to one page.
 */

export type WebsiteArchetype =
  | "landing-page"
  | "corporate-website"
  | "portfolio"
  | "marketplace"
  | "dashboard"
  | "e-commerce"
  | "saas"
  | "knowledge-base"
  | "documentation"
  | "booking-platform"
  | "unclassified";

const ARCHETYPE_SIGNALS: { type: WebsiteArchetype; re: RegExp; recommendedPages: string[] }[] = [
  { type: "e-commerce", re: /\b(store|shop|cart|checkout|product catalog|sell (products|items))\b/i, recommendedPages: ["Home", "Product listing", "Product detail", "Cart", "Checkout", "Order confirmation"] },
  { type: "marketplace", re: /\b(marketplace|buyers and sellers|listings? (from|by) (multiple|different) (sellers|vendors)|two-sided)\b/i, recommendedPages: ["Home/browse", "Listing detail", "Seller profile", "Search/filter", "Messaging", "Account"] },
  { type: "dashboard", re: /\b(admin (dashboard|panel)|analytics dashboard|internal tool|manage (users|orders|data))\b/i, recommendedPages: ["Overview", "Data table(s)", "Detail view", "Settings"] },
  { type: "saas", re: /\b(saas|subscription (app|product)|pricing tiers|free trial)\b/i, recommendedPages: ["Landing/marketing", "Pricing", "Sign up/login", "App dashboard", "Settings/billing"] },
  { type: "booking-platform", re: /\b(book(ing)?|reservation|appointment|schedule a (call|session|visit))\b/i, recommendedPages: ["Home", "Browse/search", "Availability/calendar", "Booking confirmation", "Account/bookings"] },
  { type: "portfolio", re: /\b(portfolio|showcase my work|personal (site|website)|resume site)\b/i, recommendedPages: ["Home", "Work/projects", "About", "Contact"] },
  { type: "knowledge-base", re: /\b(knowledge base|help center|faq (site|hub)|support articles)\b/i, recommendedPages: ["Home/search", "Category", "Article", "Contact support"] },
  { type: "documentation", re: /\b(docs? (site|website)|documentation (site|for)|api reference|developer docs)\b/i, recommendedPages: ["Getting started", "Guides", "API reference", "Search"] },
  { type: "corporate-website", re: /\b(company website|corporate (site|website)|about (us|our company)|our (services|team|mission))\b/i, recommendedPages: ["Home", "About", "Services", "Team", "Contact"] },
  { type: "landing-page", re: /\b(landing page|one[- ]?pager|waitlist|coming soon page|single page (site|website))\b/i, recommendedPages: ["Single scrollable page with hero, features, and a call to action"] },
];

export interface WebsiteClassification {
  archetype: WebsiteArchetype;
  recommendedPages: string[];
  confident: boolean;
}

/** Classifies which real website structure fits the request, if determinable. */
export function classifyWebsiteArchetype(userText: string): WebsiteClassification {
  for (const signal of ARCHETYPE_SIGNALS) {
    if (signal.re.test(userText)) {
      return { archetype: signal.type, recommendedPages: signal.recommendedPages, confident: true };
    }
  }
  return { archetype: "unclassified", recommendedPages: [], confident: false };
}

export function buildWebsiteIntelligenceNote(classification: WebsiteClassification): string | null {
  if (!classification.confident) return null;
  return (
    `WEBSITE INTELLIGENCE: this request is shaped like a real "${classification.archetype}" — ` +
    `do NOT force it into a single page unless that's genuinely correct for this archetype. ` +
    `Recommended real structure: ${classification.recommendedPages.join(", ")}.`
  );
}
