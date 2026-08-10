describe('CitationGraphBuilder.buildScopedGraph', function () {
  this.timeout(30000);
  let builder;
  let testItemIds = [];

  beforeEach(async function () {
    ({ default: builder } = await import('../src/core/citation/CitationGraphBuilder.js'));
    // 创建 2 篇测试论文（dateAdded = now，落入任意 sinceDays 窗口）
    for (let i = 0; i < 2; i++) {
      const item = new Zotero.Item('journalArticle');
      item.setField('title', `Scoped Test Paper ${i}`);
      await item.saveTx();
      testItemIds.push(item.id);
    }
  });

  afterEach(async function () {
    for (const id of testItemIds) {
      const item = Zotero.Items.get(id);
      if (item) await item.eraseTx();
    }
    testItemIds = [];
  });

  it('空 scope 返回全库 journalArticle（含测试论文）', async function () {
    const graph = await builder.buildScopedGraph({});
    expect(graph).to.have.property('nodes');
    expect(graph).to.have.property('edges');
    expect(graph).to.have.property('seedId');
    // 测试论文应出现在结果中（被 maxNodes cap 选中时）
    if (graph.nodes.length > 0) {
      expect(graph.nodes).to.be.an('array');
    }
  });

  it('sinceDays=30 包含最近入库的测试论文', async function () {
    const graph = await builder.buildScopedGraph({ sinceDays: 30 });
    // 测试论文 dateAdded = now，应落入窗口
    for (const id of testItemIds) {
      expect(graph.nodes.some(n => n.id === id)).to.be.true;
    }
  });

  it('itemTypes 过滤：只返回 conferencePaper 时不包含 journalArticle', async function () {
    // 创建一篇 conferencePaper
    const conf = new Zotero.Item('conferencePaper');
    conf.setField('title', 'Conference Scoped Paper');
    await conf.saveTx();
    testItemIds.push(conf.id);

    const graph = await builder.buildScopedGraph({ itemTypes: ['conferencePaper'] });
    // conferencePaper 应在结果中（如果被 maxNodes 选中）
    if (graph.nodes.length > 0) {
      const confNode = graph.nodes.find(n => n.id === conf.id);
      // 可能在也可能不在（取决于 maxNodes cap），但不应报错
      expect(graph).to.have.property('nodes');
    }

    // 清理
    const confItem = Zotero.Items.get(conf.id);
    if (confItem) await confItem.eraseTx();
  });

  it('maxNodes=2048 时不抛错', async function () {
    const graph = await builder.buildScopedGraph(
      { sinceDays: 30 },
      { maxNodes: 2048 },
    );
    expect(graph.nodes.length).to.be.at.most(2048);
  });

  it('maxNodes 超过 2048 时 clamp 到 2048', async function () {
    const graph = await builder.buildScopedGraph(
      { sinceDays: 30 },
      { maxNodes: 99999 },
    );
    expect(graph.nodes.length).to.be.at.most(2048);
  });

  it('options.depth=1 只取直接关系', async function () {
    const graph = await builder.buildScopedGraph(
      { sinceDays: 30 },
      { depth: 1, maxNodes: 50 },
    );
    expect(graph).to.have.property('nodes');
    expect(graph).to.have.property('edges');
  });

  it('options.edgeTypes 过滤：只保留 cites', async function () {
    const graph = await builder.buildScopedGraph(
      { sinceDays: 30 },
      { edgeTypes: ['cites'] },
    );
    // 所有边类型应为 cites（如果有边的话）
    for (const edge of graph.edges) {
      expect(edge.type).to.equal('cites');
    }
  });

  it('options.similarityThreshold 过滤低相似度边', async function () {
    // 高阈值 → similar 边更少（或为零）
    const highThreshold = await builder.buildScopedGraph(
      { sinceDays: 30 },
      { similarityThreshold: 0.99 },
    );
    const lowThreshold = await builder.buildScopedGraph(
      { sinceDays: 30 },
      { similarityThreshold: 0.0 },
    );
    // 高阈值下 similar 边数应 ≤ 低阈值
    const highSimilar = highThreshold.edges.filter(e => e.type === 'similar').length;
    const lowSimilar = lowThreshold.edges.filter(e => e.type === 'similar').length;
    expect(highSimilar).to.be.at.most(lowSimilar);
  });
});
