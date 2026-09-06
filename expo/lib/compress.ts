/**
 * Phase 12 (mobile mirror) — relevance-aware condensing for oversized tool/
 * search/memory output, used instead of blind fixed-offset truncation.
 * Scores every line by overlap with the original query plus structural
 * signals (headings, key:value, URLs, list items), keeps the highest scoring
 * lines within budget, and always anchors the first/last chunk so the source
 * stays traceable. Deterministic, no AI call — same cost discipline as the
 * rest of the roadmap.
 */
export function relevanceCompress(text: string, relevanceQuery: string, budget = 4000): string {
  if (text.length <= budget) return text;
  const queryWords = relevanceQuery.toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length >= 3);
  const allLines = text.split("\n");
  const scored = allLines.map((line, i) => {
    const lower = line.toLowerCase();
    let score = 0;
    for (const w of queryWords) if (lower.includes(w)) score += 3;
    if (/^#{1,4}\s|^[A-Z][A-Za-z ]{2,40}:$/.test(line.trim())) score += 2;
    if (/^[\w.-]+\s*[:=]/.test(line.trim())) score += 1;
    if (/https?:\/\//.test(line)) score += 1;
    if (/^[-*•]\s|^\d+[.)]\s/.test(line.trim())) score += 1;
    if (i < 5 || i >= allLines.length - 5) score += 1;
    return { line, score, i };
  });
  const anchorHead = Math.min(20, Math.floor(allLines.length * 0.1));
  const anchorTail = Math.min(10, Math.floor(allLines.length * 0.05));
  const keepIdx = new Set<number>();
  for (let i = 0; i < anchorHead; i++) keepIdx.add(i);
  for (let i = Math.max(0, allLines.length - anchorTail); i < allLines.length; i++) keepIdx.add(i);
  let used = 0;
  for (const i of keepIdx) used += allLines[i].length + 1;
  const rest = scored.filter((s) => !keepIdx.has(s.i)).sort((a, b) => b.score - a.score);
  for (const s of rest) {
    if (used + s.line.length + 1 > budget) continue;
    keepIdx.add(s.i);
    used += s.line.length + 1;
  }
  const orderedKept = [...keepIdx].sort((a, b) => a - b);
  const resultLines: string[] = [];
  let lastIdx = -1;
  for (const i of orderedKept) {
    if (lastIdx !== -1 && i > lastIdx + 1) {
      resultLines.push(`[… ${i - lastIdx - 1} less-relevant line(s) compressed out — original was ${text.length.toLocaleString()} chars total …]`);
    }
    resultLines.push(allLines[i]);
    lastIdx = i;
  }
  return resultLines.join("\n");
}
