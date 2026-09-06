/** Core domain types for AUN Deep Mind. */

export interface ProjectFile {
  /** Virtual path inside the generated app, e.g. "index.html" */
  path: string;
  content: string;
}

export type ChatRole = "user" | "assistant" | "system";

export interface ChatMessage {
  id: string;
  role: ChatRole;
  content: string;
  /** Persisted per-message activity log (provider selection, retries, parser result, files written) */
  activity?: string[];
  createdAt: number;
}

export interface Version {
  id: string;
  /** Short label, e.g. the user prompt that produced it */
  label: string;
  /** Bundled single-file snapshot (used for diffs and legacy versions) */
  html: string;
  /** Multi-file snapshot (present on versions created after Phase 8) */
  files?: ProjectFile[];
  createdAt: number;
}

export interface Project {
  id: string;
  name: string;
  description: string;
  templateId: string | null;
  files: ProjectFile[];
  messages: ChatMessage[];
  versions?: Version[];
  /** AI-maintained running summary of what this app is and what happened so far */
  brief?: string;
  /** Per-project notes (decisions, naming, data shapes) injected into every build */
  notes?: string[];
  createdAt: number;
  updatedAt: number;
}

export interface Template {
  id: string;
  name: string;
  tagline: string;
  emoji: string;
  /** Tailwind gradient classes used on the gallery card */
  gradient: string;
  html: string;
}
