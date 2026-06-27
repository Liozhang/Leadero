/**
 * ReadingTimeStore schema migration + clearItemIds test
 *
 * Verifies:
 * 1. v1 -> v2 table rebuild migration: item_id column becomes nullable, old data preserved
 * 2. clearItemIds sets NULL instead of DELETE, preserving historical reading-time stats
 */
const expect = window.expect;

describe('ReadingTimeStore v2 migration + clearItemIds', function () {
  this.timeout(30000);

  async function insertRecord(itemId, collectionId, duration = 10) {
    await Zotero.DB.queryAsync(
      `INSERT INTO leadero_reading_time
        (item_id, collection_id, duration_minutes, started_at, recorded_at)
       VALUES (?, ?, ?, ?, ?)`,
      [itemId, collectionId, duration, Date.now() - 60000, Date.now()],
    );
  }

  beforeEach(async function () {
    // Clean test records (use sentinel itemId range to avoid touching real data)
    await Zotero.DB.queryAsync(
      `DELETE FROM leadero_reading_time WHERE item_id BETWEEN 70000 AND 79999`,
    );
    // Also clean rows that were cleared to NULL item_id by previous tests
    await Zotero.DB.queryAsync(
      `DELETE FROM leadero_reading_time
       WHERE item_id IS NULL AND started_at > ?`,
      [Date.now() - 300000], // 5 minutes ago — covers test session only
    );
  });

  it('schema v2: item_id column is nullable', async function () {
    // Reinitialize to trigger migration if not yet run
    const { readingTimeStore } = Zotero.Leadero.cleanup;
    await readingTimeStore.initialize();

    const cols = await Zotero.DB.queryAsync(`PRAGMA table_info(leadero_reading_time)`);
    const itemIdCol = cols.find((c) => c.name === 'item_id');
    expect(itemIdCol, 'item_id column exists').to.exist;
    expect(itemIdCol.notnull, 'item_id is nullable (notnull=0)').to.equal(0);

    // Confirm version bumped
    const rows = await Zotero.DB.queryAsync(
      `SELECT version FROM leadero_schema_versions WHERE name = 'readingTime'`,
    );
    expect(rows[0].version, 'schema v2').to.be.at.least(2);
  });

  it('clearItemIds sets item_id to NULL, preserves duration', async function () {
    await insertRecord(77001, null, 15);
    await insertRecord(77002, null, 25);

    const { readingTimeStore } = Zotero.Leadero.cleanup;
    await readingTimeStore.clearItemIds([77001]);

    const rows = await Zotero.DB.queryAsync(
      `SELECT item_id, duration_minutes FROM leadero_reading_time
       WHERE item_id BETWEEN 70000 AND 79999 OR item_id IS NULL
       ORDER BY duration_minutes`,
    );
    expect(rows.length, 'both rows preserved').to.equal(2);
    const cleared = rows.find((r) => r.duration_minutes === 15);
    expect(cleared.item_id, 'cleared row item_id NULL').to.be.null;
    const kept = rows.find((r) => r.duration_minutes === 25);
    expect(kept.item_id, 'kept row item_id unchanged').to.equal(77002);
  });

  it('clearCollectionIds sets collection_id to NULL', async function () {
    await insertRecord(77003, 88001, 30);

    const { readingTimeStore } = Zotero.Leadero.cleanup;
    await readingTimeStore.clearCollectionIds([88001]);

    const rows = await Zotero.DB.queryAsync(
      `SELECT collection_id FROM leadero_reading_time WHERE item_id = 77003`,
    );
    expect(rows.length, 'row preserved').to.equal(1);
    expect(rows[0].collection_id, 'collection_id NULL').to.be.null;
  });

  it('preserves historical SUM (stats stable)', async function () {
    await insertRecord(77004, null, 45);

    const { readingTimeStore } = Zotero.Leadero.cleanup;

    const beforeRows = await Zotero.DB.queryAsync(
      `SELECT COALESCE(SUM(duration_minutes), 0) AS total
       FROM leadero_reading_time WHERE item_id BETWEEN 70000 AND 79999`,
    );
    const before = beforeRows[0].total;

    await readingTimeStore.clearItemIds([77004]);

    // After clear, row's item_id is NULL, so we need to sum NULL item_id too
    const afterRows = await Zotero.DB.queryAsync(
      `SELECT COALESCE(SUM(duration_minutes), 0) AS total
       FROM leadero_reading_time
       WHERE item_id BETWEEN 70000 AND 79999 OR item_id IS NULL`,
    );
    expect(afterRows[0].total, 'SUM unchanged').to.equal(before);
  });
});
