/**
 * TaskContextStore — lightweight research-context container (X3).
 *
 * A "task context" is an OPTIONAL, loose bundle that groups the entities
 * involved in one piece of research work — regardless of their scale:
 *   - library items (papers)
 *   - notes (annotations, evidence, drafts)
 *   - chat/pipeline sessions
 *   - domains (discovery), protocols (reusable flows)
 *
 * Key design (purposes-spec.md §8 X3, V1.1 correction):
 *   - LIGHT: zero required fields beyond a label; create friction <5s.
 *   - SCALE-AWARE: `scale` field drives progressive disclosure
 *     (ephemeral/short need no milestones; long does).
 *   - LOOSE: links are references, not ownership — deleting a context
 *     never cascades to the underlying items/notes.
 *   - REUSES Protocol: reusable flows already have a first-class object
 *     (src/core/protocol/); TaskContext links to them, does not replace.
 *
 * Persisted to its own sqlite file (leadero_task_contexts.sqlite), mirroring
 * the TaskStore pattern — keeps Zotero's main DB clean.
 *
 * @module core/task/TaskContextStore
 */

import { getExternalDb, migrateTableFromMainDb } from "./externalDb";

/** Scale of a task context — drives UI progressive disclosure. */
export type TaskContextScale = 'ephemeral' | 'short' | 'reusable' | 'long';

/** The kind of entity a link points to (loose typing, no hard FK). */
export type TaskContextLinkKind =
  | 'item'        // Zotero library item
  | 'note'        // Zotero note
  | 'session'     // chat / pipeline session
  | 'domain'      // leadero_domains id
  | 'protocol'    // leadero_protocols id (reusable flow)
  | 'collection'; // Zotero collection

/** A loose reference from a context to an entity. */
export interface TaskContextLink {
  contextId: string;
  kind: TaskContextLinkKind;
  /** Entity ID (itemId number, noteId, sessionId string, domainId, etc.). */
  entityId: string;
  /** Optional role hint (e.g. "seed", "background", "method", "draft"). */
  role?: string;
  createdAt: number;
}

/** A research task context. */
export interface TaskContext {
  id: string;
  label: string;
  scale: TaskContextScale;
  status: 'active' | 'closed' | 'archived';
  description?: string;
  createdAt: number;
  updatedAt: number;
  closedAt?: number;
}

const SCHEMA = `
CREATE TABLE IF NOT EXISTS task_contexts (
  id TEXT PRIMARY KEY,
  label TEXT NOT NULL,
  scale TEXT NOT NULL DEFAULT 'short',
  status TEXT NOT NULL DEFAULT 'active',
  description TEXT,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  closed_at INTEGER
);
CREATE INDEX IF NOT EXISTS idx_task_contexts_status ON task_contexts(status);
CREATE INDEX IF NOT EXISTS idx_task_contexts_scale ON task_contexts(scale);

CREATE TABLE IF NOT EXISTS task_context_links (
  context_id TEXT NOT NULL,
  kind TEXT NOT NULL,
  entity_id TEXT NOT NULL,
  role TEXT,
  created_at INTEGER NOT NULL,
  PRIMARY KEY (context_id, kind, entity_id),
  FOREIGN KEY (context_id) REFERENCES task_contexts(id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS idx_task_context_links_context ON task_context_links(context_id);
CREATE INDEX IF NOT EXISTS idx_task_context_links_entity ON task_context_links(kind, entity_id);
`;

class TaskContextStore {
  private initialized = false;

  /** Dedicated connection to leadero_task_contexts.sqlite — see externalDb.ts
   * for why this must NOT go through Zotero.DB. */
  private dbConn(): any {
    return getExternalDb("leadero_task_contexts.sqlite");
  }

  async init(): Promise<void> {
    if (this.initialized) return;

    // Enable FK enforcement (external connections don't inherit the main
    // DB's foreign_keys pragma, and SQLite disables it by default)
    await this.dbConn().queryAsync("PRAGMA foreign_keys = ON", []);

    // Check if tables exist in the external database
    const result = await this.dbConn().queryAsync(
      "SELECT name FROM sqlite_master WHERE type='table' AND name='task_contexts'",
      []
    ).catch((_e: any): any => null);

    // Create tables if not present
    if (!result || (Array.isArray(result) && result.length === 0)) {
      const statements = SCHEMA.split(";").filter(s => s.trim());
      for (const stmt of statements) {
        if (stmt.trim()) {
          try {
            await this.dbConn().queryAsync(stmt, []);
          } catch (stmtErr: any) {
            // Log but don't fail — some statements (indexes) may fail silently
            if (stmtErr.message?.includes("already exists") === false) {
              throw stmtErr;
            }
          }
        }
      }
    }

    // One-time migration from the old `{db:}` bug (see externalDb.ts)
    await migrateTableFromMainDb(this.dbConn(), "task_contexts");
    await migrateTableFromMainDb(this.dbConn(), "task_context_links");

    this.initialized = true;
  }

  private ensureInit(): void {
    if (!this.initialized) throw new Error("TaskContextStore not initialized");
  }

  private newId(): string {
    return `tc_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
  }

  /** Create a context. Minimal: just a label. Returns the created context. */
  async create(args: {
    label: string;
    scale?: TaskContextScale;
    description?: string;
  }): Promise<TaskContext> {
    await this.init();
    this.ensureInit();
    const now = Date.now();
    const ctx: TaskContext = {
      id: this.newId(),
      label: args.label,
      scale: args.scale ?? 'short',
      status: 'active',
      description: args.description,
      createdAt: now,
      updatedAt: now,
    };
    const Zotero = (globalThis as any).Zotero;
    await this.dbConn().queryAsync(
      `INSERT INTO task_contexts (id, label, scale, status, description, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [ctx.id, ctx.label, ctx.scale, ctx.status, ctx.description ?? null, now, now]
    );
    return ctx;
  }

  /** Link an entity to a context (idempotent via PK). */
  async addLink(args: {
    contextId: string;
    kind: TaskContextLinkKind;
    entityId: string | number;
    role?: string;
  }): Promise<void> {
    await this.init();
    this.ensureInit();
    const now = Date.now();
    const Zotero = (globalThis as any).Zotero;
    await this.dbConn().queryAsync(
      `INSERT OR IGNORE INTO task_context_links (context_id, kind, entity_id, role, created_at)
       VALUES (?, ?, ?, ?, ?)`,
      [args.contextId, args.kind, String(args.entityId), args.role ?? null, now]
    );
    await this.dbConn().queryAsync(
      `UPDATE task_contexts SET updated_at = ? WHERE id = ?`,
      [now, args.contextId]
    );
  }

  /** Remove a link (does NOT touch the underlying entity — loose binding). */
  async removeLink(contextId: string, kind: TaskContextLinkKind, entityId: string | number): Promise<void> {
    await this.init();
    this.ensureInit();
    const Zotero = (globalThis as any).Zotero;
    await this.dbConn().queryAsync(
      `DELETE FROM task_context_links WHERE context_id = ? AND kind = ? AND entity_id = ?`,
      [contextId, kind, String(entityId)]
    );
  }

  /** Get a context with its links. */
  async get(contextId: string): Promise<{ context: TaskContext; links: TaskContextLink[] } | null> {
    await this.init();
    this.ensureInit();
    const Zotero = (globalThis as any).Zotero;
    const ctxRows = await this.dbConn().queryAsync(
      `SELECT * FROM task_contexts WHERE id = ?`, [contextId]
    );
    if (!ctxRows || ctxRows.length === 0) return null;
    const c = ctxRows[0];
    const context: TaskContext = {
      id: c.id, label: c.label, scale: c.scale, status: c.status,
      description: c.description ?? undefined,
      createdAt: c.created_at, updatedAt: c.updated_at,
      closedAt: c.closed_at ?? undefined,
    };
    const linkRows = await this.dbConn().queryAsync(
      `SELECT * FROM task_context_links WHERE context_id = ? ORDER BY created_at`, [contextId]
    );
    const links: TaskContextLink[] = (linkRows || []).map((r: any) => ({
      contextId: r.context_id, kind: r.kind, entityId: r.entity_id,
      role: r.role ?? undefined, createdAt: r.created_at,
    }));
    return { context, links };
  }

  /** List contexts, optionally filtered by status. */
  async list(status?: 'active' | 'closed' | 'archived'): Promise<TaskContext[]> {
    await this.init();
    this.ensureInit();
    const Zotero = (globalThis as any).Zotero;
    const rows = status
      ? await this.dbConn().queryAsync(
          `SELECT * FROM task_contexts WHERE status = ? ORDER BY updated_at DESC`, [status]
        )
      : await this.dbConn().queryAsync(
          `SELECT * FROM task_contexts ORDER BY updated_at DESC`,
          []
        );
    return (rows || []).map((r: any) => ({
      id: r.id, label: r.label, scale: r.scale, status: r.status,
      description: r.description ?? undefined,
      createdAt: r.created_at, updatedAt: r.updated_at,
      closedAt: r.closed_at ?? undefined,
    }));
  }

  /** Find all contexts linked to a given entity (reverse lookup). */
  async findByEntity(kind: TaskContextLinkKind, entityId: string | number): Promise<TaskContext[]> {
    await this.init();
    this.ensureInit();
    const Zotero = (globalThis as any).Zotero;
    const rows = await this.dbConn().queryAsync(
      `SELECT tc.* FROM task_contexts tc
       JOIN task_context_links tcl ON tcl.context_id = tc.id
       WHERE tcl.kind = ? AND tcl.entity_id = ?
       ORDER BY tc.updated_at DESC`,
      [kind, String(entityId)]
    );
    return (rows || []).map((r: any) => ({
      id: r.id, label: r.label, scale: r.scale, status: r.status,
      description: r.description ?? undefined,
      createdAt: r.created_at, updatedAt: r.updated_at,
      closedAt: r.closed_at ?? undefined,
    }));
  }

  /** Close/archive a context (does NOT delete linked entities). */
  async updateStatus(contextId: string, status: 'active' | 'closed' | 'archived'): Promise<void> {
    await this.init();
    this.ensureInit();
    const now = Date.now();
    const Zotero = (globalThis as any).Zotero;
    await this.dbConn().queryAsync(
      `UPDATE task_contexts SET status = ?, updated_at = ?, closed_at = ? WHERE id = ?`,
      [status, now, status !== 'active' ? now : null, contextId]
    );
  }

  /** Delete a context entirely (links cascade-delete; underlying entities untouched). */
  async delete(contextId: string): Promise<void> {
    await this.init();
    this.ensureInit();
    const Zotero = (globalThis as any).Zotero;
    await this.dbConn().queryAsync(`DELETE FROM task_contexts WHERE id = ?`, [contextId]);
  }
}

export default new TaskContextStore();
