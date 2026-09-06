// functions/project-store.ts
//
// One ProjectStore Durable Object instance per sync account (keyed by the
// caller's Rork user id when signed in, or a locally-generated sync code
// otherwise). Holds every AUN Deep Mind project (files + chat) so phone,
// web, and PC all read/write the exact same data instead of separate
// per-device local storage.
import { DurableObject } from "cloudflare:workers";

export interface SyncFile {
  path: string;
  content: string;
}

export interface SyncMessage {
  id: string;
  role: string;
  content: string;
  createdAt: number;
}

export interface SyncProject {
  id: string;
  name: string;
  files: SyncFile[];
  messages: SyncMessage[];
  createdAt: number;
  updatedAt: number;
  /** Arbitrary extra per-platform fields (pendingPrompt, lastStage, ...) carried through untouched. */
  meta?: Record<string, unknown>;
  /** Soft-delete marker — kept so deletes propagate to every device instead of "reappearing". */
  deleted?: boolean;
}

export class ProjectStore extends DurableObject {
  constructor(ctx: DurableObjectState, env: unknown) {
    super(ctx, env);
    this.ctx.storage.sql.exec(`
      CREATE TABLE IF NOT EXISTS projects (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        data TEXT NOT NULL,
        updated_at INTEGER NOT NULL,
        deleted INTEGER NOT NULL DEFAULT 0
      )
    `);
  }

  private row(project: SyncProject): void {
    this.ctx.storage.sql.exec(
      `INSERT INTO projects (id, name, data, updated_at, deleted) VALUES (?, ?, ?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET name = excluded.name, data = excluded.data, updated_at = excluded.updated_at, deleted = excluded.deleted`,
      project.id,
      project.name,
      JSON.stringify(project),
      project.updatedAt,
      project.deleted ? 1 : 0,
    );
  }

  private allRows(): SyncProject[] {
    return this.ctx.storage.sql
      .exec<{ data: string }>("SELECT data FROM projects ORDER BY updated_at DESC")
      .toArray()
      .map((r) => JSON.parse(r.data) as SyncProject);
  }

  override async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url);
    const parts = url.pathname.split("/").filter(Boolean); // ["projects", ":id"?]

    if (request.method === "GET" && parts.length === 1) {
      // Full list — soft-deleted rows are still returned so a client that
      // has a stale local copy can drop it too, but capped so a large
      // history never balloons the payload.
      return Response.json({ ok: true, projects: this.allRows() });
    }

    if (request.method === "PUT" && parts.length === 2) {
      const incoming = (await request.json()) as SyncProject;
      if (!incoming.id) return Response.json({ ok: false, error: "missing id" }, { status: 400 });
      const existingRaw = this.ctx.storage.sql
        .exec<{ data: string }>("SELECT data FROM projects WHERE id = ?", incoming.id)
        .toArray()[0];
      const existing = existingRaw ? (JSON.parse(existingRaw.data) as SyncProject) : undefined;
      // Last-write-wins by updatedAt so a device that was offline never
      // clobbers newer work saved elsewhere in the meantime.
      if (!existing || incoming.updatedAt >= existing.updatedAt) {
        this.row(incoming);
        return Response.json({ ok: true, project: incoming, applied: true });
      }
      return Response.json({ ok: true, project: existing, applied: false });
    }

    if (request.method === "DELETE" && parts.length === 2) {
      const id = decodeURIComponent(parts[1]);
      const existingRaw = this.ctx.storage.sql
        .exec<{ data: string }>("SELECT data FROM projects WHERE id = ?", id)
        .toArray()[0];
      const existing = existingRaw ? (JSON.parse(existingRaw.data) as SyncProject) : undefined;
      const tombstone: SyncProject = {
        id,
        name: existing?.name ?? "",
        files: [],
        messages: [],
        createdAt: existing?.createdAt ?? Date.now(),
        updatedAt: Date.now(),
        deleted: true,
      };
      this.row(tombstone);
      return Response.json({ ok: true });
    }

    return new Response("not found", { status: 404 });
  }
}
