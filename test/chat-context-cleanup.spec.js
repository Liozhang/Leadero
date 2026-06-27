/**
 * SessionRepo.removeItemFromContext / removeCollectionFromContext 测试
 *
 * 验证:从 chat_sessions.context JSON 中删除 itemId/paperItemId/collectionId 字段,
 * 保留 selectedText、customInstructions 等其他字段。对话消息、summary 完整保留。
 */
const expect = window.expect;

describe('SessionRepo context cleanup', function () {
  this.timeout(30000);

  const SOUL_ID = 'test-soul-cleanup';

  async function createSession(id, context) {
    await Zotero.DB.queryAsync(
      `INSERT INTO leadero_chat_sessions
        (id, soul_id, title, created_at, updated_at, message_count, pinned, context, summary)
       VALUES (?, ?, 'Test', ?, ?, 0, 0, ?, NULL)`,
      [id, SOUL_ID, Date.now(), Date.now(), context ? JSON.stringify(context) : null],
    );
  }

  async function addMessage(sessionId, content) {
    const msgId = `msg_${sessionId}_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    await Zotero.DB.queryAsync(
      `INSERT INTO leadero_chat_messages
        (id, session_id, soul_id, role, content, metadata, timestamp, created_at)
       VALUES (?, ?, ?, 'user', ?, NULL, ?, ?)`,
      [msgId, sessionId, SOUL_ID, content, Date.now(), Date.now()],
    );
  }

  async function getContext(sessionId) {
    const rows = await Zotero.DB.queryAsync(
      `SELECT context FROM leadero_chat_sessions WHERE id = ?`,
      [sessionId],
    );
    if (!rows[0]?.context) return null;
    return JSON.parse(rows[0].context);
  }

  async function getMessageCount(sessionId) {
    const rows = await Zotero.DB.queryAsync(
      `SELECT COUNT(*) AS cnt FROM leadero_chat_messages WHERE session_id = ?`,
      [sessionId],
    );
    return rows[0].cnt;
  }

  beforeEach(async function () {
    await Zotero.DB.queryAsync(
      `DELETE FROM leadero_chat_messages WHERE soul_id = ?`,
      [SOUL_ID],
    );
    await Zotero.DB.queryAsync(
      `DELETE FROM leadero_chat_sessions WHERE soul_id = ?`,
      [SOUL_ID],
    );
  });

  it('removeItemFromContext deletes itemId, preserves selectedText', async function () {
    await createSession('cleanup-test-1', {
      itemId: 44001,
      selectedText: 'important selection',
      customInstructions: 'be terse',
    });
    await addMessage('cleanup-test-1', 'hello');

    const { SessionRepo } = Zotero.Leadero.cleanup;
    await SessionRepo.removeItemFromContext([44001]);

    const ctx = await getContext('cleanup-test-1');
    expect(ctx, 'context still exists').to.exist;
    expect(ctx.itemId, 'itemId deleted').to.be.undefined;
    expect(ctx.selectedText, 'selectedText preserved').to.equal('important selection');
    expect(ctx.customInstructions, 'customInstructions preserved').to.equal('be terse');
    expect(await getMessageCount('cleanup-test-1'), 'messages preserved').to.equal(1);
  });

  it('removeItemFromContext deletes paperItemId', async function () {
    await createSession('cleanup-test-2', { paperItemId: 44002 });

    const { SessionRepo } = Zotero.Leadero.cleanup;
    await SessionRepo.removeItemFromContext([44002]);

    const ctx = await getContext('cleanup-test-2');
    expect(ctx.paperItemId, 'paperItemId deleted').to.be.undefined;
  });

  it('removeCollectionFromContext deletes collectionId', async function () {
    await createSession('cleanup-test-3', {
      collectionId: 33001,
      customInstructions: 'keep me',
    });

    const { SessionRepo } = Zotero.Leadero.cleanup;
    await SessionRepo.removeCollectionFromContext([33001]);

    const ctx = await getContext('cleanup-test-3');
    expect(ctx.collectionId, 'collectionId deleted').to.be.undefined;
    expect(ctx.customInstructions, 'customInstructions preserved').to.equal('keep me');
  });

  it('removes only matching fields, leaves other sessions untouched', async function () {
    await createSession('cleanup-test-4a', { itemId: 44003 });
    await createSession('cleanup-test-4b', { itemId: 44004 });

    const { SessionRepo } = Zotero.Leadero.cleanup;
    await SessionRepo.removeItemFromContext([44003]);

    const ctxA = await getContext('cleanup-test-4a');
    const ctxB = await getContext('cleanup-test-4b');
    expect(ctxA.itemId, 'A itemId deleted').to.be.undefined;
    expect(ctxB.itemId, 'B itemId untouched').to.equal(44004);
  });

  it('is a no-op when no context references the item', async function () {
    const { SessionRepo } = Zotero.Leadero.cleanup;
    await SessionRepo.removeItemFromContext([999999]); // no throw
  });

  it('handles corrupted context JSON gracefully', async function () {
    await Zotero.DB.queryAsync(
      `INSERT INTO leadero_chat_sessions
        (id, soul_id, title, created_at, updated_at, message_count, pinned, context, summary)
       VALUES ('cleanup-test-corrupt', ?, 'Corrupt', ?, ?, 0, 0, '{bad json', NULL)`,
      [SOUL_ID, Date.now(), Date.now()],
    );

    const { SessionRepo } = Zotero.Leadero.cleanup;
    await SessionRepo.removeItemFromContext([44005]); // no throw

    const rows = await Zotero.DB.queryAsync(
      `SELECT context FROM leadero_chat_sessions WHERE id = 'cleanup-test-corrupt'`,
    );
    expect(rows[0].context, 'corrupt JSON untouched').to.equal('{bad json');
  });
});
