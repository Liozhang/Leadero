/**
 * CrossDomainStore — SQLite persistence for cross-domain discovery sessions.
 *
 * Uses Zotero.DB for all database operations, following the VersionedStore pattern.
 */

import VersionedStore from '../utils/VersionedStore';
import { queryPlain } from '../data/queryPlain';
import { CrossDomainReport } from '../../types/crossdomain';

export class CrossDomainStore extends VersionedStore {
  private static readonly SCHEMA_NAME = 'cross_domain';
  private static readonly SCHEMA_VERSION = 1;
  protected SCHEMA_VERSION = CrossDomainStore.SCHEMA_VERSION;
  protected SCHEMA_NAME = CrossDomainStore.SCHEMA_NAME;

  private static instance: CrossDomainStore | null = null;

  static getInstance(): CrossDomainStore {
    if (!CrossDomainStore.instance) {
      CrossDomainStore.instance = new CrossDomainStore();
    }
    return CrossDomainStore.instance;
  }

  private constructor() {
    super();
  }

  /** Ensure schema tables exist before any operation */
  private async ensureReady(): Promise<void> {
    await this.ensureSchema();
  }

  protected async createSchema(): Promise<void> {
    const db = Zotero.DB;

    await db.queryAsync(`
      CREATE TABLE IF NOT EXISTS leadero_cross_domain_sessions (
        id TEXT PRIMARY KEY,
        title TEXT NOT NULL,
        status TEXT NOT NULL DEFAULT 'draft',
        problem_description TEXT NOT NULL,
        domain_hints TEXT,
        created_at REAL NOT NULL,
        updated_at REAL NOT NULL
      )
    `);

    await db.queryAsync(`
      CREATE TABLE IF NOT EXISTS leadero_cross_domain_messages (
        id TEXT PRIMARY KEY,
        session_id TEXT NOT NULL REFERENCES leadero_cross_domain_sessions(id) ON DELETE CASCADE,
        role TEXT NOT NULL,
        content TEXT NOT NULL,
        message_type TEXT NOT NULL,
        metadata TEXT,
        created_at REAL NOT NULL
      )
    `);

    await db.queryAsync(`
      CREATE TABLE IF NOT EXISTS leadero_cross_domain_reports (
        id TEXT PRIMARY KEY,
        session_id TEXT NOT NULL REFERENCES leadero_cross_domain_sessions(id) ON DELETE CASCADE,
        problem_structure TEXT NOT NULL,
        candidates TEXT NOT NULL,
        reasoning_chain TEXT NOT NULL,
        generated_at REAL NOT NULL
      )
    `);

    await db.queryAsync(`
      CREATE TABLE IF NOT EXISTS leadero_cross_domain_entities (
        id TEXT PRIMARY KEY,
        session_id TEXT NOT NULL REFERENCES leadero_cross_domain_sessions(id) ON DELETE CASCADE,
        name TEXT NOT NULL,
        domain TEXT NOT NULL,
        type TEXT NOT NULL,
        description TEXT NOT NULL,
        concept_tags TEXT NOT NULL,
        related_domains TEXT NOT NULL,
        reference_list TEXT NOT NULL,
        created_at REAL NOT NULL
      )
    `);
  }

  protected async migrate(_fromVersion: number): Promise<void> {
    // Future migrations here
  }

  // === Session CRUD ===

  async createSession(session: {
    id: string;
    title: string;
    problemDescription: string;
    domainHints?: { domain?: string; constraints?: string[]; goal?: string };
  }): Promise<void> {
    await this.ensureReady();
    // CLAUDE.md: INSERT must be wrapped in transaction
    const now = Date.now();
    await Zotero.DB.executeTransaction(async () => {
      await Zotero.DB.queryAsync(
        `INSERT INTO leadero_cross_domain_sessions
         (id, title, status, problem_description, domain_hints, created_at, updated_at)
         VALUES (?, ?, 'draft', ?, ?, ?, ?)`,
        [
          session.id, session.title, session.problemDescription,
          session.domainHints ? JSON.stringify(session.domainHints) : null,
          now, now,
        ]
      );
    });
  }

  async updateSessionStatus(id: string, status: string): Promise<void> {
    await this.ensureReady();
    await Zotero.DB.queryAsync(
      `UPDATE leadero_cross_domain_sessions SET status = ?, updated_at = ? WHERE id = ?`,
      [status, Date.now(), id]
    );
  }

  async getSessions(): Promise<Array<{
    id: string; title: string; status: string;
    problemDescription: string; domainHints?: Record<string, unknown>;
    createdAt: number; updatedAt: number;
  }>> {
    await this.ensureReady();
    const rows = await queryPlain(
      `SELECT id, title, status, problem_description, domain_hints, created_at, updated_at
       FROM leadero_cross_domain_sessions ORDER BY updated_at DESC`
    );
    return rows.map(r => ({
      id: r.id, title: r.title, status: r.status,
      problemDescription: r.problem_description,
      domainHints: r.domain_hints ? JSON.parse(r.domain_hints) : undefined,
      createdAt: r.created_at, updatedAt: r.updated_at,
    }));
  }

  async getSession(id: string): Promise<{
    id: string; title: string; status: string;
    problemDescription: string; domainHints?: Record<string, unknown>;
    createdAt: number; updatedAt: number;
  } | null> {
    await this.ensureReady();
    const rows = await queryPlain(
      `SELECT id, title, status, problem_description, domain_hints, created_at, updated_at
       FROM leadero_cross_domain_sessions WHERE id = ?`,
      [id]
    );
    if (!rows.length) return null;
    const r = rows[0];
    return {
      id: r.id, title: r.title, status: r.status,
      problemDescription: r.problem_description,
      domainHints: r.domain_hints ? JSON.parse(r.domain_hints) : undefined,
      createdAt: r.created_at, updatedAt: r.updated_at,
    };
  }

  async deleteSession(id: string): Promise<void> {
    await this.ensureReady();
    // CLAUDE.md: DELETE must be wrapped in transaction
    await Zotero.DB.executeTransaction(async () => {
      await Zotero.DB.queryAsync(`DELETE FROM leadero_cross_domain_messages WHERE session_id = ?`, [id]);
      await Zotero.DB.queryAsync(`DELETE FROM leadero_cross_domain_reports WHERE session_id = ?`, [id]);
      await Zotero.DB.queryAsync(`DELETE FROM leadero_cross_domain_entities WHERE session_id = ?`, [id]);
      await Zotero.DB.queryAsync(`DELETE FROM leadero_cross_domain_sessions WHERE id = ?`, [id]);
    });
  }

  // === Message CRUD ===

  async addMessage(msg: {
    id: string; sessionId: string; role: string;
    content: string; messageType: string; metadata?: Record<string, unknown>;
  }): Promise<void> {
    await this.ensureReady();
    // CLAUDE.md: INSERT must be wrapped in transaction
    await Zotero.DB.executeTransaction(async () => {
      await Zotero.DB.queryAsync(
        `INSERT INTO leadero_cross_domain_messages
         (id, session_id, role, content, message_type, metadata, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
        [msg.id, msg.sessionId, msg.role, msg.content, msg.messageType,
         msg.metadata ? JSON.stringify(msg.metadata) : null, Date.now()]
      );
    });
  }

  async getMessages(sessionId: string): Promise<Array<{
    id: string; sessionId: string; role: string; content: string;
    messageType: string; metadata?: Record<string, unknown>; createdAt: number;
  }>> {
    await this.ensureReady();
    const rows = await queryPlain(
      `SELECT id, session_id, role, content, message_type, metadata, created_at
       FROM leadero_cross_domain_messages WHERE session_id = ? ORDER BY created_at ASC`,
      [sessionId]
    );
    return rows.map(r => ({
      id: r.id, sessionId: r.session_id, role: r.role, content: r.content,
      messageType: r.message_type,
      metadata: r.metadata ? JSON.parse(r.metadata) : undefined,
      createdAt: r.created_at,
    }));
  }

  // === Report CRUD ===

  async saveReport(report: CrossDomainReport): Promise<void> {
    await this.ensureReady();
    // CLAUDE.md: INSERT must be wrapped in transaction
    await Zotero.DB.executeTransaction(async () => {
      await Zotero.DB.queryAsync(
        `INSERT INTO leadero_cross_domain_reports
         (id, session_id, problem_structure, candidates, reasoning_chain, generated_at)
         VALUES (?, ?, ?, ?, ?, ?)`,
        [report.id, report.sessionId, JSON.stringify(report.problemStructure),
         JSON.stringify(report.candidates), JSON.stringify(report.reasoningChain), report.generatedAt]
      );
    });
  }

  async getReport(sessionId: string): Promise<CrossDomainReport | null> {
    await this.ensureReady();
    const rows = await queryPlain(
      `SELECT id, session_id, problem_structure, candidates, reasoning_chain, generated_at
       FROM leadero_cross_domain_reports WHERE session_id = ?`,
      [sessionId]
    );
    if (!rows.length) return null;
    const r = rows[0];
    return {
      id: r.id, sessionId: r.session_id,
      problemStructure: JSON.parse(r.problem_structure),
      candidates: JSON.parse(r.candidates),
      reasoningChain: JSON.parse(r.reasoning_chain),
      generatedAt: r.generated_at,
    };
  }

  // === Entity CRUD ===

  async createEntity(entity: {
    id: string; sessionId: string; name: string; domain: string;
    type: string; description: string; conceptTags: string[];
    relatedDomains: string[]; references: { title: string; url?: string; summary: string }[];
  }): Promise<void> {
    await this.ensureReady();
    // CLAUDE.md: INSERT must be wrapped in transaction
    await Zotero.DB.executeTransaction(async () => {
      await Zotero.DB.queryAsync(
        `INSERT INTO leadero_cross_domain_entities
         (id, session_id, name, domain, type, description, concept_tags, related_domains, reference_list, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [entity.id, entity.sessionId, entity.name, entity.domain, entity.type,
         entity.description, JSON.stringify(entity.conceptTags), JSON.stringify(entity.relatedDomains),
         JSON.stringify(entity.references), Date.now()]
      );
    });
  }

  async getEntities(sessionId: string): Promise<Array<{
    id: string; sessionId: string; name: string; domain: string;
    type: string; description: string; conceptTags: string[];
    relatedDomains: string[]; references: { title: string; url?: string; summary: string }[];
    createdAt: number;
  }>> {
    await this.ensureReady();
    const rows = await queryPlain(
      `SELECT id, session_id, name, domain, type, description, concept_tags,
              related_domains, reference_list, created_at
       FROM leadero_cross_domain_entities WHERE session_id = ? ORDER BY created_at ASC`,
      [sessionId]
    );
    return rows.map(r => ({
      id: r.id, sessionId: r.session_id, name: r.name, domain: r.domain,
      type: r.type, description: r.description,
      conceptTags: JSON.parse(r.concept_tags),
      relatedDomains: JSON.parse(r.related_domains),
      references: JSON.parse(r.reference_list),
      createdAt: r.created_at,
    }));
  }
}
