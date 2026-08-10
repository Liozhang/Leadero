describe('AcademicBrainStore.getRecentConceptGraph', function () {
  this.timeout(30000);
  const TEST_CONCEPT = 'TestRecentConcept';
  let store;
  let testItemId;

  beforeEach(async function () {
    ({ default: store } = await import('../src/core/brain/AcademicBrainStore.js'));
    await Zotero.DB.queryAsync(
      `DELETE FROM leadero_academic_knowledge WHERE concept = ?`, [TEST_CONCEPT],
    );
    // 新建 Zotero item，dateAdded 默认 = now，天然落在 30 天窗口内
    const item = new Zotero.Item('journalArticle');
    item.setField('title', 'Test Source Paper');
    await item.saveTx();
    testItemId = item.id;

    await Zotero.DB.queryAsync(
      `INSERT INTO leadero_academic_knowledge
       (concept, description, level, knowledge_type, domain, confidence, source_item_ids, status, is_hidden)
       VALUES (?, ?, 'L2', 'method', NULL, 0.8, ?, 'active', 0)`,
      [TEST_CONCEPT, 'desc', JSON.stringify([testItemId])],
    );
  });

  afterEach(async function () {
    if (testItemId) {
      const item = Zotero.Items.get(testItemId);
      if (item) await item.eraseTx();
    }
    await Zotero.DB.queryAsync(
      `DELETE FROM leadero_academic_knowledge WHERE concept = ?`, [TEST_CONCEPT],
    );
  });

  it('返回来源文章在窗口内的概念', async function () {
    const sinceMs = Date.now() - 30 * 86400000;
    const graph = await store.getRecentConceptGraph(sinceMs, 30);
    expect(graph.nodes.some(n => n.label === TEST_CONCEPT)).to.be.true;
  });

  it('窗口外（sinceMs 在未来）不返回概念', async function () {
    const sinceMs = Date.now() + 86400000; // 明天
    const graph = await store.getRecentConceptGraph(sinceMs, 30);
    expect(graph.nodes.some(n => n.label === TEST_CONCEPT)).to.be.false;
  });
});
