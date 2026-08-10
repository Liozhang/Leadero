/**
 * TokenUsageStore.clearItemIds / clearCollectionIds 测试
 *
 * 验证:UPDATE 设 NULL(而非 DELETE),保留行记录,使历史统计不变。
 */
const expect = window.expect;

describe('TokenUsageStore.clearItemIds (UPDATE NULL)', function () {
  this.timeout(30000);

  async function insertRecord(itemId, collectionId, totalTokens = 100) {
    await Zotero.DB.queryAsync(
      `INSERT INTO leadero_token_usage
        (feature, model_id, prompt_tokens, completion_tokens, total_tokens,
         cache_read_tokens, cache_write_tokens, reasoning_tokens, is_estimated,
         session_id, soul_id, item_id, collection_id, created_at)
       VALUES ('test', 'test-model', 50, 50, ?, 0, 0, 0, 0, NULL, NULL, ?, ?, ?)`,
      [totalTokens, itemId, collectionId, Date.now()],
    );
  }

  beforeEach(async function () {
    await Zotero.DB.queryAsync(`DELETE FROM leadero_token_usage WHERE feature = 'test'`);
  });

  it('clearItemIds sets item_id to NULL, preserves row', async function () {
    await insertRecord(88801, null, 100);
    await insertRecord(88802, null, 200);

    const { tokenUsageStore } = Zotero.Leadero.cleanup;
    await tokenUsageStore.clearItemIds([88801]);

    const rows = await Zotero.DB.queryAsync(
      `SELECT item_id, total_tokens FROM leadero_token_usage WHERE feature = 'test' ORDER BY total_tokens`,
    );
    expect(rows.length, 'both rows preserved').to.equal(2);
    const clearedRow = rows.find((r) => r.total_tokens === 100);
    expect(clearedRow.item_id, 'cleared row item_id is NULL').to.be.null;
    const keptRow = rows.find((r) => r.total_tokens === 200);
    expect(keptRow.item_id, 'kept row item_id unchanged').to.equal(88802);
  });

  it('clearCollectionIds sets collection_id to NULL', async function () {
    await insertRecord(null, 99901, 150);

    const { tokenUsageStore } = Zotero.Leadero.cleanup;
    await tokenUsageStore.clearCollectionIds([99901]);

    const rows = await Zotero.DB.queryAsync(
      `SELECT collection_id FROM leadero_token_usage WHERE feature = 'test'`,
    );
    expect(rows.length, 'row preserved').to.equal(1);
    expect(rows[0].collection_id, 'collection_id NULL').to.be.null;
  });

  it('preserves historical stats (SUM unchanged)', async function () {
    await insertRecord(88803, null, 500);

    const { tokenUsageStore } = Zotero.Leadero.cleanup;

    const beforeRows = await Zotero.DB.queryAsync(
      `SELECT COALESCE(SUM(total_tokens), 0) AS total FROM leadero_token_usage WHERE feature = 'test'`,
    );
    const before = beforeRows[0].total;

    await tokenUsageStore.clearItemIds([88803]);

    const afterRows = await Zotero.DB.queryAsync(
      `SELECT COALESCE(SUM(total_tokens), 0) AS total FROM leadero_token_usage WHERE feature = 'test'`,
    );
    expect(afterRows[0].total, 'SUM unchanged after clear').to.equal(before);
  });

  it('is a no-op for empty input', async function () {
    const { tokenUsageStore } = Zotero.Leadero.cleanup;
    await tokenUsageStore.clearItemIds([]); // should not throw
  });
});
