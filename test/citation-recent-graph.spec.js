describe('CitationGraphBuilder.buildRecentGraph', function () {
  this.timeout(30000);
  let builder;
  let testItemId;

  beforeEach(async function () {
    ({ default: builder } = await import('../src/core/citation/CitationGraphBuilder.js'));
    const item = new Zotero.Item('journalArticle');
    item.setField('title', 'Test Recent Paper');
    await item.saveTx(); // dateAdded = now，落在窗口内
    testItemId = item.id;
  });

  afterEach(async function () {
    if (testItemId) {
      const item = Zotero.Items.get(testItemId);
      if (item) await item.eraseTx();
    }
  });

  it('返回最近 N 天入库的论文节点（PaperGraphData 结构）', async function () {
    const graph = await builder.buildRecentGraph(30, 50);
    expect(graph).to.have.property('nodes');
    expect(graph).to.have.property('edges');
    expect(graph).to.have.property('seedId');
    expect(graph.nodes.some(n => n.id === testItemId)).to.be.true;
  });
});
