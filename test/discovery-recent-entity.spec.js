describe('DomainEntityStore.getRecentEntityGraph', function () {
  this.timeout(30000);
  const TEST_DOMAIN = 'test-recent-domain';
  const TEST_ENTITY = 'TestRecentEntity';
  let store;

  beforeEach(async function () {
    ({ default: store } = await import('../src/core/discovery/DomainEntityStore.js'));
    await Zotero.DB.queryAsync(
      `DELETE FROM leadero_domain_entities WHERE name = ?`, [TEST_ENTITY],
    );
    await Zotero.DB.queryAsync(
      `DELETE FROM leadero_domains WHERE id = ?`, [TEST_DOMAIN],
    );
    await Zotero.DB.queryAsync(
      `INSERT INTO leadero_domains (id, name) VALUES (?, ?)`,
      [TEST_DOMAIN, TEST_DOMAIN],
    );
    await Zotero.DB.queryAsync(
      `INSERT INTO leadero_domain_entities
       (entity_type, name, description, domain_id, domain_name, confidence, created_at)
       VALUES ('method', ?, 'desc', ?, ?, 0.8, ?)`,
      [TEST_ENTITY, TEST_DOMAIN, TEST_DOMAIN, Date.now()],
    );
  });

  afterEach(async function () {
    await Zotero.DB.queryAsync(
      `DELETE FROM leadero_domain_entities WHERE name = ?`, [TEST_ENTITY],
    );
    await Zotero.DB.queryAsync(
      `DELETE FROM leadero_domains WHERE id = ?`, [TEST_DOMAIN],
    );
  });

  it('返回 created_at 在窗口内的实体', async function () {
    const sinceMs = Date.now() - 30 * 86400000;
    const graph = await store.getRecentEntityGraph(sinceMs, 50);
    expect(graph.nodes.some(n => n.name === TEST_ENTITY)).to.be.true;
  });

  it('窗口外不返回', async function () {
    const sinceMs = Date.now() + 86400000;
    const graph = await store.getRecentEntityGraph(sinceMs, 50);
    expect(graph.nodes.some(n => n.name === TEST_ENTITY)).to.be.false;
  });
});
