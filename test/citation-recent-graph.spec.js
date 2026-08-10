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

  it('maxNodes=200 时不抛错且节点数不超过上限', async function () {
    const graph = await builder.buildRecentGraph(30, 200);
    expect(graph.nodes.length).to.be.at.most(200);
  });

  it('maxNodes 超过 2048 时 clamp 到 2048', async function () {
    // buildRecentGraph 内部 clamp，不会因超大 maxNodes 抛错
    const graph = await builder.buildRecentGraph(30, 99999);
    expect(graph.nodes.length).to.be.at.most(2048);
  });
});
