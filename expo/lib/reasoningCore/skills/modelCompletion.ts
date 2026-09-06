/**
 * AUN1 Section 28 — shared model-completion + file-block-parsing primitive.
 *
 * This is the SAME code buildEngine.ts's runBuildChat() has always used to
 * turn a completion into real files (fenced ```file: blocks) — moved here,
 * unchanged, so it can be called from exactly ONE place by both:
 *   1. runBuildChat()'s own generation call site (unchanged behavior), and
 *   2. the create_component SkillAdapter's run() (adapters.ts), when a
 *      caller supplies a real `complete` transport + messages.
 * Neither caller duplicates this logic — both import it from here. This is
 * the "smallest safe extraction boundary" for create_component: NOT a
 * separate generation flow, just the one primitive genuinely shared by the
 * whole per-request generation step, wrapped so create_component's adapter
 * can invoke the real production code path instead of an inert stub.
 */

export interface CompletionMessage {
  role: "system" | "user" | "assistant";
  content: string;
}

/** Parses ```file:path fenced blocks out of a raw model reply. */
export function parseFiles(raw: string): { path: string; content: string }[] {
  const files: { path: string; content: string }[] = [];
  const re = /```file:([^\n]+)\n([\s\S]*?)```/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(raw))) {
    files.push({ path: m[1].trim(), content: m[2].replace(/\n$/, "") });
  }
  return files;
}

export function stripFileBlocks(raw: string): string {
  return raw.replace(/```file:[^\n]+\n[\s\S]*?```/g, "").trim();
}

/**
 * Runs exactly one model completion over `messages` and parses the real file
 * blocks + reply text out of it. This is the ONLY generation primitive
 * create_component's adapter uses — it never makes its own separate model
 * call, so routing a request through the adapter instead of the old inline
 * call site never doubles the number of completions made for that request.
 */
export async function generateFilesFromModel(
  complete: (msgs: CompletionMessage[]) => Promise<string>,
  messages: CompletionMessage[],
): Promise<{ raw: string; reply: string; files: { path: string; content: string }[] }> {
  const raw = await complete(messages);
  return { raw, reply: stripFileBlocks(raw), files: parseFiles(raw) };
}
