/**
 * AUN2 Phase 4 (Autonomous Research Engine), Sections 12-13 — Community
 * Knowledge, RFC & Standards Research. See expo/lib for the full header —
 * logic is byte-identical.
 */

export interface CommunitySignal {
  domain: "stackoverflow.com" | "reddit.com";
  count?: number;
  kind: "votes" | "answers" | "upvotes" | "unknown";
}

const SO_COUNT_RE = /(\d+)\s*(votes?|answers?)\b/gi;
const REDDIT_COUNT_RE = /(\d+)\s*upvotes?\b/gi;

export function extractCommunitySignals(text: string, mentionsDomain: (domain: string) => boolean): CommunitySignal[] {
  const signals: CommunitySignal[] = [];
  if (mentionsDomain("stackoverflow.com")) {
    let m: RegExpExecArray | null;
    const re = new RegExp(SO_COUNT_RE);
    while ((m = re.exec(text))) {
      const kind = m[2].toLowerCase().startsWith("vote") ? "votes" : "answers";
      signals.push({ domain: "stackoverflow.com", count: Number.parseInt(m[1], 10), kind });
      if (signals.length >= 10) break;
    }
  }
  if (mentionsDomain("reddit.com")) {
    let m: RegExpExecArray | null;
    const re = new RegExp(REDDIT_COUNT_RE);
    while ((m = re.exec(text))) {
      signals.push({ domain: "reddit.com", count: Number.parseInt(m[1], 10), kind: "upvotes" });
      if (signals.length >= 10) break;
    }
  }
  return signals;
}

export function formatCommunitySignals(signals: CommunitySignal[]): string {
  if (signals.length === 0) return "";
  return `Community signals: ${signals.map((s) => `${s.domain} (${s.count ?? "?"} ${s.kind})`).join(", ")}`;
}

export interface StandardsReference {
  kind: "rfc" | "w3c" | "ietf" | "ecma";
  identifier: string;
}

const RFC_RE = /\bRFC\s?(\d{3,5})\b/gi;
const ECMA_RE = /\bECMA-(\d{2,4})\b/gi;

export function extractStandardsReferences(text: string, officialStandardsDomains: string[]): StandardsReference[] {
  const refs: StandardsReference[] = [];
  let m: RegExpExecArray | null;
  const rfcRe = new RegExp(RFC_RE);
  while ((m = rfcRe.exec(text))) refs.push({ kind: "rfc", identifier: `RFC ${m[1]}` });
  const ecmaRe = new RegExp(ECMA_RE);
  while ((m = ecmaRe.exec(text))) refs.push({ kind: "ecma", identifier: `ECMA-${m[1]}` });
  for (const d of officialStandardsDomains) {
    if (d.includes("w3.org")) refs.push({ kind: "w3c", identifier: d });
    if (d.includes("ietf.org")) refs.push({ kind: "ietf", identifier: d });
  }
  return refs;
}

export function formatStandardsReferences(refs: StandardsReference[]): string {
  if (refs.length === 0) return "";
  return `Standards referenced: ${[...new Set(refs.map((r) => r.identifier))].join(", ")}`;
}
