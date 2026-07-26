/**
 * DomainEntityStore.removeItemReferences 测试
 *
 * 验证:从 related_item_ids JSON 数组中移除被删 itemID。
 * 模式参照 AcademicBrainStore.cleanupForItems:
 *   - 实体本身保留(概念跨 item 共享)
 *   - 只从 JSON 数组移除 itemID
 *   - 空数组置 NULL
 */
const expect = window.expect;

describe('DomainEntityStore.removeItemReferences', function () {
  this.timeout(30000);

  const DOMAIN_ID = 'test-domain-cleanup';
  const DOMAIN_NAME = 'Test Domain';

  async function setupDomain() {
    await Zotero.DB.queryAsync(
      `INSERT OR REPLACE INTO leadero_domains (id, name, status, created_at, updated_at)
       VALUES (?, ?, 'active', ?, ?)`,
      [DOMAIN_ID, DOMAIN_NAME, Date.now(), Date.now()],
    );
  }

  async function insertEntity(name, relatedIds) {
    await Zotero.DB.queryAsync(
      `INSERT OR REPLACE INTO leadero_domain_entities
        (entity_type, name, domain_id, domain_name, description, related_item_ids,
         confidence, mention_count, is_in_library, source, created_at, updated_at)
       VALUES ('concept', ?, ?, ?, 'desc', ?, 0.8, 1, 0, 'ai', ?, ?)`,
      [name, DOMAIN_ID, DOMAIN_NAME, relatedIds ? JSON.stringify(relatedIds) : null, Date.now(), Date.now()],
    );
  }

  async function getEntity(name) {
    const rows = await Zotero.DB.queryAsync(
      `SELECT id, related_item_ids, description FROM leadero_domain_entities
       WHERE name = ? AND domain_id = ?`,
      [name, DOMAIN_ID],
    );
    return rows[0];
  }

  beforeEach(async function () {
    await Zotero.DB.queryAsync(
      `DELETE FROM leadero_domain_entities WHERE domain_id = ?`,
      [DOMAIN_ID],
    );
    await setupDomain();
  });

  after(async function () {
    await Zotero.DB.queryAsync(
      `DELETE FROM leadero_domain_entities WHERE domain_id = ?`,
      [DOMAIN_ID],
    );
    await Zotero.DB.queryAsync(`DELETE FROM leadero_domains WHERE id = ?`, [DOMAIN_ID]);
  });

  it('removes itemID from related_item_ids JSON array', async function () {
    await insertEntity('Entity-A', [55501, 55502]);
    await insertEntity('Entity-B', [55502, 55503]);
    await insertEntity('Entity-C', [55501, 55503]);

    const { domainEntityStore } = Zotero.Leadero.cleanup;
    await domainEntityStore.removeItemReferences([55502]);

    const a = await getEntity('Entity-A');
    const b = await getEntity('Entity-B');
    const c = await getEntity('Entity-C');

    expect(JSON.parse(a.related_item_ids), 'A: 55501 only').to.deep.equal([55501]);
    expect(JSON.parse(b.related_item_ids), 'B: 55503 only').to.deep.equal([55503]);
    expect(JSON.parse(c.related_item_ids), 'C: unchanged').to.deep.equal([55501, 55503]);
  });

  it('sets related_item_ids to NULL when array becomes empty', async function () {
    await insertEntity('Entity-Solo', [55504]);

    const { domainEntityStore } = Zotero.Leadero.cleanup;
    await domainEntityStore.removeItemReferences([55504]);

    const solo = await getEntity('Entity-Solo');
    expect(solo.related_item_ids, 'NULL when empty').to.be.null;
    // Content fields preserved
    expect(solo.description, 'description preserved').to.equal('desc');
  });

  it('preserves entity row and all content fields', async function () {
    await insertEntity('Entity-Keep', [55505]);

    const { domainEntityStore } = Zotero.Leadero.cleanup;
    await domainEntityStore.removeItemReferences([55505]);

    const rows = await Zotero.DB.queryAsync(
      `SELECT COUNT(*) AS cnt FROM leadero_domain_entities WHERE name = 'Entity-Keep'`,
    );
    expect(rows[0].cnt, 'entity row not deleted').to.equal(1);
  });

  it('is a no-op when no entities reference the item', async function () {
    const { domainEntityStore } = Zotero.Leadero.cleanup;
    await domainEntityStore.removeItemReferences([999999]); // should not throw
  });

  it('handles corrupted JSON gracefully', async function () {
    // Insert row with invalid JSON directly via SQL
    await Zotero.DB.queryAsync(
      `INSERT INTO leadero_domain_entities
        (entity_type, name, domain_id, domain_name, description, related_item_ids,
         confidence, mention_count, is_in_library, source, created_at, updated_at)
       VALUES ('concept', 'Entity-Corrupt', ?, ?, 'desc', '{not valid json',
        0.8, 1, 0, 'ai', ?, ?)`,
      [DOMAIN_ID, DOMAIN_NAME, Date.now(), Date.now()],
    );

    const { domainEntityStore } = Zotero.Leadero.cleanup;
    // Should not throw
    await domainEntityStore.removeItemReferences([55506]);

    const rows = await Zotero.DB.queryAsync(
      `SELECT related_item_ids FROM leadero_domain_entities WHERE name = 'Entity-Corrupt'`,
    );
    // Corrupted JSON left untouched (we don't try to fix user data)
    expect(rows[0].related_item_ids, 'corrupt JSON untouched').to.equal('{not valid json');
  });
});

describe('DomainEntityStore.clearParentItemIds', function () {
  this.timeout(30000);

  const DOMAIN_ID = 'test-domain-cleanup';
  const DOMAIN_NAME = 'Test Domain';

  async function ensureDomain() {
    await Zotero.DB.queryAsync(
      `INSERT OR REPLACE INTO leadero_domains (id, name, status, created_at, updated_at)
       VALUES (?, ?, 'active', ?, ?)`,
      [DOMAIN_ID, DOMAIN_NAME, Date.now(), Date.now()],
    );
  }

  async function insertEntityForEvidence(name) {
    await Zotero.DB.queryAsync(
      `INSERT OR REPLACE INTO leadero_domain_entities
        (entity_type, name, domain_id, domain_name, description, related_item_ids,
         confidence, mention_count, is_in_library, source, created_at, updated_at)
       VALUES ('concept', ?, ?, ?, 'desc', NULL, 0.8, 1, 0, 'ai', ?, ?)`,
      [name, DOMAIN_ID, DOMAIN_NAME, Date.now(), Date.now()],
    );
    const row = await Zotero.DB.queryAsync(`SELECT last_insert_rowid() AS id`);
    return row[0].id;
  }

  async function insertEvidence(entityId, parentItemId, title = 'ev-title', excerpt = 'ev-excerpt') {
    await Zotero.DB.queryAsync(
      `INSERT INTO leadero_entity_evidence
        (entity_id, domain_id, evidence_type, source, title, parent_item_id,
         excerpt, confidence, mining_run_id, created_at)
       VALUES (?, ?, 'quote', 'test', ?, ?, ?, 'medium', NULL, ?)`,
      [entityId, DOMAIN_ID, title, parentItemId, excerpt, Date.now()],
    );
  }

  beforeEach(async function () {
    await Zotero.DB.queryAsync(
      `DELETE FROM leadero_entity_evidence WHERE domain_id = ?`,
      [DOMAIN_ID],
    );
    await ensureDomain();
  });

  it('sets parent_item_id to NULL, preserves excerpt/title', async function () {
    const entityId = await insertEntityForEvidence('clear-parent-e2e');
    const parentItemId = 12345; // arbitrary, doesn't need to exist
    await insertEvidence(entityId, parentItemId, 'evidence-title', 'evidence-excerpt');

    // Sanity check: evidence row exists with parent_item_id set
    const before = await Zotero.DB.queryAsync(
      `SELECT parent_item_id, title, excerpt FROM leadero_entity_evidence WHERE entity_id = ?`,
      [entityId],
    );
    expect(before.length, 'evidence row exists').to.equal(1);
    expect(before[0].parent_item_id, 'parent_item_id set before').to.equal(parentItemId);

    // Run cleanup
    const { domainEntityStore } = Zotero.Leadero.cleanup;
    await domainEntityStore.clearParentItemIds([parentItemId]);

    // Verify: parent_item_id NULL, content preserved
    const after = await Zotero.DB.queryAsync(
      `SELECT parent_item_id, title, excerpt FROM leadero_entity_evidence WHERE entity_id = ?`,
      [entityId],
    );
    expect(after.length, 'evidence row still exists').to.equal(1);
    expect(after[0].parent_item_id, 'parent_item_id NULL after cleanup').to.be.null;
    expect(after[0].title, 'title preserved').to.equal('evidence-title');
    expect(after[0].excerpt, 'excerpt preserved').to.equal('evidence-excerpt');
  });

  it('is a no-op when no evidence matches', async function () {
    const { domainEntityStore } = Zotero.Leadero.cleanup;
    await domainEntityStore.clearParentItemIds([999999]); // no throw
  });
});
