/**
 * 端到端测试:Zotero item delete 触发的完整清理链路
 *
 * 这是 spec 第 7 节"集成测试(端到端)"的实现。
 * 验证所有清理在真实 Notifier 触发下生效,而非直接调用 API。
 */
const expect = window.expect;
const assert = window.assert;

describe('Orphan cleanup E2E (Zotero item erase)', function () {
  this.timeout(120000); // erase + notifier processing can be slow

  let parentItem = null;
  let noteItem = null;

  beforeEach(async function () {
    // Create parent + child note
    parentItem = new Zotero.Item('journalArticle');
    parentItem.setField('title', 'E2E Test Parent');
    parentItem.setField('DOI', '10.0000/e2e-test');
    await parentItem.saveTx();
    assert(parentItem.id, 'parent created');

    noteItem = new Zotero.Item('note');
    noteItem.parentID = parentItem.id;
    noteItem.setNote('<p>original content</p>');
    await noteItem.saveTx();
  });

  async function waitForNotifier(timeoutMs = 5000) {
    // Notifier dispatches async; give cleanup IIFEs time to run.
    // Empirically 1s is enough; pad to 5s for slow CI.
    await new Promise((resolve) => setTimeout(resolve, timeoutMs));
  }

  it('clears all orphan references after Zotero.Items.eraseTx', async function () {
    // Temporarily remove try/catch+skip to expose real failure
    const itemId = parentItem.id;
    const noteId = noteItem.id;

    // ── Inject Leadero data referencing this item ──
    // 1. Domain entity + evidence
    await Zotero.DB.queryAsync(
      `INSERT OR REPLACE INTO leadero_domains (id, name, status, created_at, updated_at)
       VALUES ('e2e-domain', 'E2E Domain', 'active', ?, ?)`,
      [Date.now(), Date.now()],
    );
    await Zotero.DB.queryAsync(
      `INSERT OR REPLACE INTO leadero_domain_entities
        (entity_type, name, domain_id, domain_name, description, related_item_ids,
         confidence, mention_count, is_in_library, source, created_at, updated_at)
       VALUES ('concept', 'E2E Concept', 'e2e-domain', 'E2E Domain', 'desc',
               ?, 0.8, 1, 0, 'ai', ?, ?)`,
      [JSON.stringify([itemId]), Date.now(), Date.now()],
    );
    const entityRows = await Zotero.DB.queryAsync(
      `SELECT id FROM leadero_domain_entities WHERE name = 'E2E Concept' AND domain_id = 'e2e-domain'`,
    );
    const entityId = entityRows[0].id;
    await Zotero.DB.queryAsync(
      `INSERT INTO leadero_entity_evidence
        (entity_id, domain_id, evidence_type, source, title, parent_item_id,
         excerpt, confidence, mining_run_id, created_at)
       VALUES (?, 'e2e-domain', 'quote', 'e2e', 'E2E Title', ?, 'E2E Excerpt', 'medium', NULL, ?)`,
      [entityId, itemId, Date.now()],
    );

    // 2. Chat session with context.itemId
    await Zotero.DB.queryAsync(
      `INSERT INTO leadero_chat_sessions
        (id, soul_id, title, created_at, updated_at, message_count, pinned, context, summary)
       VALUES ('e2e-session', 'e2e-soul', 'E2E', ?, ?, 0, 0, ?, NULL)`,
      [Date.now(), Date.now(), JSON.stringify({ itemId: itemId, selectedText: 'sel' })],
    );

    // 3. Token usage + Reading time
    await Zotero.DB.queryAsync(
      `INSERT INTO leadero_token_usage
        (feature, model_id, prompt_tokens, completion_tokens, total_tokens,
         cache_read_tokens, cache_write_tokens, reasoning_tokens, is_estimated,
         session_id, soul_id, item_id, collection_id, created_at)
       VALUES ('e2e', 'e2e-model', 10, 20, 30, 0, 0, 0, 0, NULL, NULL, ?, NULL, ?)`,
      [itemId, Date.now()],
    );
    await Zotero.DB.queryAsync(
      `INSERT INTO leadero_reading_time
        (item_id, collection_id, duration_minutes, started_at, recorded_at)
       VALUES (?, NULL, 42, ?, ?)`,
      [itemId, Date.now() - 60000, Date.now()],
    );

    // 4. Note version (will become orphan after erase — note gets deleted too)
    await Zotero.DB.queryAsync(
      `INSERT INTO leadero_note_versions
        (note_id, content, source, tool_name, session_id, created_at)
       VALUES (?, 'version snapshot', 'ai', 'e2e', NULL, ?)`,
      [noteId, Date.now()],
    );

    // ── Capture pre-erase stats ──
    const tokenBefore = (await Zotero.DB.queryAsync(
      `SELECT COALESCE(SUM(total_tokens), 0) AS t FROM leadero_token_usage WHERE feature = 'e2e'`,
    ))[0].t;
    const readingBefore = (await Zotero.DB.queryAsync(
      `SELECT COALESCE(SUM(duration_minutes), 0) AS t FROM leadero_reading_time
       WHERE item_id = ?`,
      [itemId],
    ))[0].t;
    expect(tokenBefore, 'token before = 30').to.equal(30);
    expect(readingBefore, 'reading before = 42').to.equal(42);

    // ── Trigger real Zotero erase ──
    await parentItem.eraseTx();
    await waitForNotifier();

    // ── Assertions ──
    // 1. Domain entity: related_item_ids empty -> NULL, row preserved
    const ent = (await Zotero.DB.queryAsync(
      `SELECT related_item_ids, description FROM leadero_domain_entities
       WHERE id = ?`,
      [entityId],
    ))[0];
    expect(ent, 'entity row preserved').to.exist;
    expect(ent.related_item_ids, 'related_item_ids NULL').to.be.null;
    expect(ent.description, 'description preserved').to.equal('desc');

    // 2. Evidence: parent_item_id NULL, excerpt preserved
    const ev = (await Zotero.DB.queryAsync(
      `SELECT parent_item_id, excerpt, title FROM leadero_entity_evidence WHERE entity_id = ?`,
      [entityId],
    ))[0];
    expect(ev.parent_item_id, 'evidence parent NULL').to.be.null;
    expect(ev.excerpt, 'excerpt preserved').to.equal('E2E Excerpt');

    // 3. Chat context: itemId deleted, selectedText preserved
    const sess = (await Zotero.DB.queryAsync(
      `SELECT context FROM leadero_chat_sessions WHERE id = 'e2e-session'`,
    ))[0];
    const ctx = JSON.parse(sess.context);
    expect(ctx.itemId, 'context itemId deleted').to.be.undefined;
    expect(ctx.selectedText, 'selectedText preserved').to.equal('sel');

    // 4. Token usage: row preserved, item_id NULL, total unchanged
    const tok = (await Zotero.DB.queryAsync(
      `SELECT item_id, total_tokens FROM leadero_token_usage WHERE feature = 'e2e'`,
    ))[0];
    expect(tok, 'token row preserved').to.exist;
    expect(tok.item_id, 'token item_id NULL').to.be.null;
    expect(tok.total_tokens, 'total_tokens preserved').to.equal(30);

    // 5. Reading time: row preserved, item_id NULL, duration preserved
    const rt = (await Zotero.DB.queryAsync(
      `SELECT item_id, duration_minutes FROM leadero_reading_time
       WHERE duration_minutes = 42`,
    ))[0];
    expect(rt, 'reading row preserved').to.exist;
    expect(rt.item_id, 'reading item_id NULL').to.be.null;
    expect(rt.duration_minutes, 'duration preserved').to.equal(42);

    // 6. Note version: orphan swept (noteId no longer in itemNotes)
    const orphanCount = (await Zotero.DB.queryAsync(
      `SELECT COUNT(*) AS c FROM leadero_note_versions
       WHERE note_id NOT IN (SELECT itemID FROM itemNotes)`,
    ))[0].c;
    expect(orphanCount, 'no orphan note versions').to.equal(0);
  });

  it('does NOT clean up on Zotero.Items.trash (delete-only policy)', async function () {
    const itemId = parentItem.id;

    // Inject minimal reference
    await Zotero.DB.queryAsync(
      `INSERT INTO leadero_token_usage
        (feature, model_id, prompt_tokens, completion_tokens, total_tokens,
         cache_read_tokens, cache_write_tokens, reasoning_tokens, is_estimated,
         session_id, soul_id, item_id, collection_id, created_at)
       VALUES ('e2e-trash', 'e2e-model', 0, 0, 1, 0, 0, 0, 0, NULL, NULL, ?, NULL, ?)`,
      [itemId, Date.now()],
    );

    // Trash (not erase) — trashTx fires 'trash' event, NOT 'delete'.
    // trash() requires a transaction; trashTx() wraps it automatically.
    await Zotero.Items.trashTx([itemId]);
    await waitForNotifier();

    // item_id should still be intact (not cleared) because we only listen to delete
    const rows = await Zotero.DB.queryAsync(
      `SELECT item_id FROM leadero_token_usage WHERE feature = 'e2e-trash'`,
    );
    assert(rows.length === 1, 'row should still exist after trash');
    assert.strictEqual(rows[0].item_id, itemId,
      `item_id should be ${itemId} after trash, got: ${rows[0].item_id}`);

    // Cleanup: actually erase the trashed item to avoid polluting other tests
    await parentItem.eraseTx();
    await waitForNotifier();
  });

  after(async function () {
    // Clean up test data
    try {
      await Zotero.DB.queryAsync(
        `DELETE FROM leadero_entity_evidence WHERE domain_id = 'e2e-domain'`,
      );
      await Zotero.DB.queryAsync(
        `DELETE FROM leadero_domain_entities WHERE domain_id = 'e2e-domain'`,
      );
      await Zotero.DB.queryAsync(`DELETE FROM leadero_domains WHERE id = 'e2e-domain'`);
      await Zotero.DB.queryAsync(
        `DELETE FROM leadero_chat_sessions WHERE id = 'e2e-session'`,
      );
      await Zotero.DB.queryAsync(
        `DELETE FROM leadero_token_usage WHERE feature LIKE 'e2e%'`,
      );
      await Zotero.DB.queryAsync(
        `DELETE FROM leadero_reading_time WHERE duration_minutes = 42`,
      );
    } catch { /* best effort */ }
  });
});
