/**
 * DiscussionStore — 讨论室持久化（决策 1：独立表，与 chat 隔离）。
 *
 * 两张表：
 *   leadero_discussion_sessions — 含 turn_state JSON（write-ahead 轮次状态）
 *   leadero_discussion_messages — 含 turn_index 单调序号（排序唯一依据）
 *
 * 事务模式照抄 MessageRepo：单事务内写消息 + 更新 session updated_at；
 * 不建 FTS（决策 9：讨论记录不进全局搜索）。
 */

import type {
  DiscussionSession,
  DiscussionSessionRow,
  DiscussionMessage,
  DiscussionMessageRow,
  DiscussionPhase,
  DiscussionStatus,
  DiscussionTurnState,
} from "../../types/discussion";

const SCHEMA_VERSION = 1;

function safeJsonParse<T>(raw: string | null, fallback: T): T {
  if (!raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch (e) {
    Zotero.debug("[Leadero] DiscussionStore: " + e);
    return fallback;
  }
}

function rowToSession(row: DiscussionSessionRow): DiscussionSession {
  return {
    id: row.id,
    title: row.title,
    topicItemId: row.topic_item_id ?? undefined,
    topicText: row.topic_text ?? undefined,
    participants: safeJsonParse<string[]>(row.participants, []),
    facilitatorSoulId: row.facilitator_soul_id,
    phase: row.phase as DiscussionPhase,
    status: row.status as DiscussionStatus,
    turnState: safeJsonParse<DiscussionTurnState>(row.turn_state, {
      phase: row.phase as DiscussionPhase,
      roundIndex: 0,
      turnIndexSeq: 0,
      autoAdvance: true,
      autoApproveSession: false,
      failedSouls: [],
      digestVersion: 0,
    }),
    summary: row.summary ?? undefined,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function rowToMessage(row: DiscussionMessageRow): DiscussionMessage {
  return {
    id: row.id,
    sessionId: row.session_id,
    soulId: row.soul_id,
    role: row.role as DiscussionMessage["role"],
    content: row.content,
    turnIndex: row.turn_index,
    metadata: row.metadata ? safeJsonParse<Record<string, any>>(row.metadata, {}) : undefined,
    timestamp: row.timestamp,
  };
}

export interface CreateDiscussionInput {
  id: string;
  title: string;
  topicItemId?: number;
  topicText?: string;
  participants: string[];
  facilitatorSoulId: string;
}

class DiscussionStore {
  private initialized = false;

  async initialize(): Promise<void> {
    if (this.initialized) return;
    try {
      await Zotero.DB.executeTransaction(async () => {
        await Zotero.DB.queryAsync(
          `CREATE TABLE IF NOT EXISTS leadero_schema_versions (name TEXT PRIMARY KEY, version INTEGER NOT NULL)`,
        );
        const versionRows = await Zotero.DB.queryAsync(
          "SELECT version FROM leadero_schema_versions WHERE name = ?",
          ["discussion"],
        );
        const currentVersion = ((versionRows as unknown[])[0] as any)?.version ?? 0;

        await Zotero.DB.queryAsync(`
          CREATE TABLE IF NOT EXISTS leadero_discussion_sessions (
            id TEXT PRIMARY KEY,
            title TEXT NOT NULL,
            topic_item_id INTEGER,
            topic_text TEXT,
            participants TEXT NOT NULL,
            facilitator_soul_id TEXT NOT NULL,
            phase TEXT NOT NULL,
            status TEXT NOT NULL,
            turn_state TEXT NOT NULL,
            summary TEXT,
            created_at INTEGER NOT NULL,
            updated_at INTEGER NOT NULL
          )
        `);

        await Zotero.DB.queryAsync(`
          CREATE TABLE IF NOT EXISTS leadero_discussion_messages (
            id TEXT PRIMARY KEY,
            session_id TEXT NOT NULL REFERENCES leadero_discussion_sessions(id) ON DELETE CASCADE,
            soul_id TEXT NOT NULL,
            role TEXT NOT NULL,
            content TEXT NOT NULL,
            metadata TEXT,
            turn_index INTEGER NOT NULL,
            timestamp INTEGER NOT NULL
          )
        `);

        if (currentVersion < 1) {
          await Zotero.DB.queryAsync(`
            CREATE INDEX IF NOT EXISTS idx_discussion_messages_session
            ON leadero_discussion_messages (session_id, turn_index)
          `);
          await Zotero.DB.queryAsync(`
            CREATE INDEX IF NOT EXISTS idx_discussion_sessions_updated
            ON leadero_discussion_sessions (updated_at DESC)
          `);
        }

        await Zotero.DB.queryAsync(
          "INSERT OR REPLACE INTO leadero_schema_versions (name, version) VALUES (?, ?)",
          ["discussion", SCHEMA_VERSION],
        );
      });
      this.initialized = true;
    } catch (e) {
      Zotero.debug("[Leadero] DiscussionStore initialize error: " + e);
      throw e;
    }
  }

  private ensureReady(): void {
    if (!this.initialized) {
      throw new Error("DiscussionStore not initialized — call initialize() first");
    }
  }

  async createSession(input: CreateDiscussionInput): Promise<DiscussionSession> {
    this.ensureReady();
    const now = Date.now();
    const turnState: DiscussionTurnState = {
      phase: "discussion",
      roundIndex: 0,
      turnIndexSeq: 0,
      autoAdvance: true,
      autoApproveSession: false,
      failedSouls: [],
      digestVersion: 0,
    };
    await Zotero.DB.queryAsync(
      `INSERT INTO leadero_discussion_sessions
        (id, title, topic_item_id, topic_text, participants, facilitator_soul_id,
         phase, status, turn_state, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        input.id,
        input.title,
        input.topicItemId ?? null,
        input.topicText ?? null,
        JSON.stringify(input.participants),
        input.facilitatorSoulId,
        "discussion",
        "idle",
        JSON.stringify(turnState),
        now,
        now,
      ],
    );
    return {
      id: input.id,
      title: input.title,
      topicItemId: input.topicItemId,
      topicText: input.topicText,
      participants: [...input.participants],
      facilitatorSoulId: input.facilitatorSoulId,
      phase: "discussion",
      status: "idle",
      turnState,
      createdAt: now,
      updatedAt: now,
    };
  }

  async getSession(id: string): Promise<DiscussionSession | null> {
    this.ensureReady();
    const rows = (await Zotero.DB.queryAsync(
      "SELECT * FROM leadero_discussion_sessions WHERE id = ?",
      [id],
    )) as DiscussionSessionRow[];
    if (!rows || rows.length === 0) return null;
    return rowToSession(rows[0]);
  }

  async listSessions(): Promise<DiscussionSession[]> {
    this.ensureReady();
    const rows = (await Zotero.DB.queryAsync(
      "SELECT * FROM leadero_discussion_sessions ORDER BY updated_at DESC LIMIT 100",
    )) as DiscussionSessionRow[];
    return (rows || []).map(rowToSession);
  }

  /** 局部更新（编排器单写者专用；participants/turnState 原子覆盖） */
  async updateSession(
    id: string,
    patch: Partial<{
      title: string;
      participants: string[];
      phase: DiscussionPhase;
      status: DiscussionStatus;
      turnState: DiscussionTurnState;
      summary: string;
    }>,
  ): Promise<void> {
    this.ensureReady();
    const sets: string[] = ["updated_at = ?"];
    const params: any[] = [Date.now()];
    if (patch.title !== undefined) {
      sets.push("title = ?");
      params.push(patch.title);
    }
    if (patch.participants !== undefined) {
      sets.push("participants = ?");
      params.push(JSON.stringify(patch.participants));
    }
    if (patch.phase !== undefined) {
      sets.push("phase = ?");
      params.push(patch.phase);
    }
    if (patch.status !== undefined) {
      sets.push("status = ?");
      params.push(patch.status);
    }
    if (patch.turnState !== undefined) {
      // json_patch 合并而非整对象覆写：调用方的读-改-写跨 await（如插话清零
      // 计数 vs 轮末 write-ahead）会互相丢字段——SQL 内合并让部分更新可交错
      sets.push("turn_state = json_patch(turn_state, ?)");
      params.push(JSON.stringify(patch.turnState));
    }
    if (patch.summary !== undefined) {
      sets.push("summary = ?");
      params.push(patch.summary);
    }
    params.push(id);
    await Zotero.DB.queryAsync(
      `UPDATE leadero_discussion_sessions SET ${sets.join(", ")} WHERE id = ?`,
      params,
    );
  }

  /** 标记所有 running/paused 的会话为 interrupted（启动恢复入口） */
  async markInterruptedSessions(): Promise<DiscussionSession[]> {
    this.ensureReady();
    const rows = (await Zotero.DB.queryAsync(
      "SELECT * FROM leadero_discussion_sessions WHERE status IN ('running', 'paused')",
    )) as DiscussionSessionRow[];
    const affected = (rows || []).map(rowToSession);
    if (affected.length > 0) {
      await Zotero.DB.queryAsync(
        "UPDATE leadero_discussion_sessions SET status = 'interrupted' WHERE status IN ('running', 'paused')",
      );
    }
    return affected;
  }

  async addMessage(msg: {
    sessionId: string;
    soulId: string;
    role: DiscussionMessage["role"];
    content: string;
    turnIndex: number;
    metadata?: Record<string, any>;
  }): Promise<DiscussionMessage> {
    this.ensureReady();
    const id = `dmsg_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
    const now = Date.now();
    await Zotero.DB.executeTransaction(async () => {
      await Zotero.DB.queryAsync(
        `INSERT INTO leadero_discussion_messages
          (id, session_id, soul_id, role, content, metadata, turn_index, timestamp)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          id,
          msg.sessionId,
          msg.soulId,
          msg.role,
          msg.content,
          msg.metadata ? JSON.stringify(msg.metadata) : null,
          msg.turnIndex,
          now,
        ],
      );
      await Zotero.DB.queryAsync(
        "UPDATE leadero_discussion_sessions SET updated_at = ? WHERE id = ?",
        [now, msg.sessionId],
      );
    });
    return {
      id,
      sessionId: msg.sessionId,
      soulId: msg.soulId,
      role: msg.role,
      content: msg.content,
      turnIndex: msg.turnIndex,
      metadata: msg.metadata,
      timestamp: now,
    };
  }

  /**
   * 读消息（返回仍按 turn_index ASC — 唯一排序依据）。
   * 压测场景 6：默认 limit 取大值（chat 侧 50 条上限是正确性 bug，讨论
   * 5 人×10 轮很快超限；调用方仍可显式传更大值）。
   *
   * 尾读语义（2026-08-23 审计 P0-1 修复）：SQL 取 turn_index **最新**的
   * limit 条再倒回正序——原 `ASC LIMIT` 取的是最旧窗口，导致路由器拿到
   * 开场转写、长讨论（>limit 条）的最新发言进不了任何 LLM 上下文/纪要。
   * 超限截掉的旧消息由 turnState.digest 快照兜底（这正是 digest 的职责）。
   */
  async getMessages(sessionId: string, limit: number = 500): Promise<DiscussionMessage[]> {
    this.ensureReady();
    const rows = (await Zotero.DB.queryAsync(
      "SELECT * FROM leadero_discussion_messages WHERE session_id = ? ORDER BY turn_index DESC LIMIT ?",
      [sessionId, limit],
    )) as DiscussionMessageRow[];
    return (rows || []).map(rowToMessage).reverse();
  }

  /** 各 soul 发言计数（选人权重输入；从 DB 推导而非内存计数） */
  async getMessageCountsBySoul(sessionId: string): Promise<Record<string, number>> {
    this.ensureReady();
    const rows = (await Zotero.DB.queryAsync(
      `SELECT soul_id, COUNT(*) as cnt FROM leadero_discussion_messages
       WHERE session_id = ? AND role = 'assistant' GROUP BY soul_id`,
      [sessionId],
    )) as Array<{ soul_id: string; cnt: number }>;
    const out: Record<string, number> = {};
    for (const r of rows || []) out[r.soul_id] = r.cnt;
    return out;
  }

  async deleteSession(id: string): Promise<void> {
    this.ensureReady();
    await Zotero.DB.executeTransaction(async () => {
      await Zotero.DB.queryAsync(
        "DELETE FROM leadero_discussion_messages WHERE session_id = ?",
        [id],
      );
      await Zotero.DB.queryAsync(
        "DELETE FROM leadero_discussion_sessions WHERE id = ?",
        [id],
      );
    });
  }
}

const discussionStore = new DiscussionStore();
export default discussionStore;
export { discussionStore, DiscussionStore };
