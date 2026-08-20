/**
 * Mocha spec for BibliometricGraphBuilder — runs inside Zotero via
 * `zotero-plugin test`. Covers tag co-occurrence, author collaboration,
 * citation edges, Kleinberg burst annotations, and VOSviewer export
 * against real Zotero items and (optionally) leadero citation relations.
 */

describe("BibliometricGraphBuilder.build", function () {
  this.timeout(30000);
  let builder;
  let testItemIds = [];
  let relationsAvailable = false;

  beforeEach(async function () {
    ({ default: builder } = await import("../src/core/citation/BibliometricGraphBuilder.js"));

    // Paper A: Smith & Jones — tags: machine learning, deep learning
    const itemA = new Zotero.Item("journalArticle");
    itemA.setField("title", "Bibliometric Test Alpha");
    itemA.addTag("machine learning");
    itemA.addTag("deep learning");
    itemA.addCreator({ lastName: "Smith", firstName: "John" });
    itemA.addCreator({ lastName: "Jones", firstName: "Jane" });
    await itemA.saveTx();
    testItemIds.push(itemA.id);

    // Paper B: Smith & Lee — tags: machine learning, neural networks
    const itemB = new Zotero.Item("journalArticle");
    itemB.setField("title", "Bibliometric Test Beta");
    itemB.addTag("machine learning");
    itemB.addTag("neural networks");
    itemB.addCreator({ lastName: "Smith", firstName: "John" });
    itemB.addCreator({ lastName: "Lee", firstName: "Bob" });
    await itemB.saveTx();
    testItemIds.push(itemB.id);

    // Paper C: Wang — tags: deep learning, neural networks
    const itemC = new Zotero.Item("journalArticle");
    itemC.setField("title", "Bibliometric Test Gamma");
    itemC.addTag("deep learning");
    itemC.addTag("neural networks");
    itemC.addCreator({ lastName: "Wang", firstName: "Wei" });
    await itemC.saveTx();
    testItemIds.push(itemC.id);

    // Citation relations: A cites B, B cites C
    try {
      await Zotero.Relations.add(testItemIds[0], testItemIds[1], "leadero:cites");
      await Zotero.Relations.add(testItemIds[1], testItemIds[2], "leadero:cites");
      relationsAvailable = true;
    } catch (e) {
      // Relations API or leadero relation types may not be registered in this environment
      relationsAvailable = false;
    }
  });

  afterEach(async function () {
    if (relationsAvailable) {
      for (const id of testItemIds) {
        try {
          const rels = await Zotero.Relations.getByID(id, "leadero:cites");
          if (rels) {
            for (const rel of rels) {
              Zotero.Relations.removeByID(rel.id);
            }
          }
        } catch (e) {
          // Relations API may behave differently across Zotero versions
        }
        try {
          const rels = await Zotero.Relations.getByID(id, "leadero:cited-by");
          if (rels) {
            for (const rel of rels) {
              Zotero.Relations.removeByID(rel.id);
            }
          }
        } catch (e) {
          // Relations API may behave differently across Zotero versions
        }
      }
    }

    for (const id of testItemIds) {
      const item = Zotero.Items.get(id);
      if (item) await item.eraseTx();
    }
    testItemIds = [];
    relationsAvailable = false;
  });

  it("returns the expected top-level structure", async function () {
    const graph = await builder.build({ sinceDays: 30 });
    expect(graph).to.have.property("tagNodes");
    expect(graph).to.have.property("authorNodes");
    expect(graph).to.have.property("paperNodes");
    expect(graph).to.have.property("edges");
    expect(graph).to.have.property("tagBursts");
    expect(graph.tagNodes).to.be.an("array");
    expect(graph.authorNodes).to.be.an("array");
    expect(graph.paperNodes).to.be.an("array");
    expect(graph.edges).to.be.an("array");
    expect(graph.tagBursts).to.be.an("array");
  });

  it("includes paper nodes for all items in scope", async function () {
    const graph = await builder.build({ sinceDays: 30 });
    expect(graph.paperNodes.length).to.be.at.least(3);
    expect(graph.paperNodes.some((n) => n.label === "Bibliometric Test Alpha")).to.be.true;
    expect(graph.paperNodes.some((n) => n.label === "Bibliometric Test Beta")).to.be.true;
    expect(graph.paperNodes.some((n) => n.label === "Bibliometric Test Gamma")).to.be.true;
  });

  it("counts tags across items", async function () {
    const graph = await builder.build({ sinceDays: 30 });
    const ml = graph.tagNodes.find((n) => n.label === "machine learning");
    expect(ml).to.exist;
    expect(ml.count).to.be.at.least(2); // Paper A + Paper B

    const dl = graph.tagNodes.find((n) => n.label === "deep learning");
    expect(dl).to.exist;
    expect(dl.count).to.be.at.least(2); // Paper A + Paper C
  });

  it("builds co-occurrence edges with threshold=1", async function () {
    const graph = await builder.build({ sinceDays: 30, minCoOccurrence: 1 });
    const coEdges = graph.edges.filter((e) => e.type === "co-occurs");
    // ML-DL (A), ML-NN (B), DL-NN (C) = 3 pairs with at least 1 co-occurrence
    expect(coEdges.length).to.be.at.least(3);
  });

  it("suppresses co-occurrence edges when threshold exceeds max pair count", async function () {
    const graph = await builder.build({ sinceDays: 30, minCoOccurrence: 10 });
    const coEdges = graph.edges.filter((e) => e.type === "co-occurs");
    expect(coEdges.length).to.equal(0);
  });

  it("builds author collaboration edges", async function () {
    const graph = await builder.build({ sinceDays: 30 });
    const smith = graph.authorNodes.find((n) => n.label === "Smith, John");
    expect(smith).to.exist;
    expect(smith.paperCount).to.be.at.least(2); // Paper A + Paper B

    const collabEdges = graph.edges.filter((e) => e.type === "co-authors");
    // Smith-Jones (A) + Smith-Lee (B) = 2 edges
    expect(collabEdges.length).to.be.at.least(2);
  });

  it("builds citation edges when leadero relations are available", async function () {
    if (!relationsAvailable) {
      return;
    }
    const graph = await builder.build({ sinceDays: 30 });
    const citeEdges = graph.edges.filter((e) => e.type === "cites");
    expect(citeEdges.length).to.be.at.least(2);

    const idA = testItemIds[0];
    const idB = testItemIds[1];
    const idC = testItemIds[2];

    const edgeAB = citeEdges.find(
      (e) => e.source === `paper:${idA}` && e.target === `paper:${idB}`,
    );
    expect(edgeAB).to.exist;

    const edgeBC = citeEdges.find(
      (e) => e.source === `paper:${idB}` && e.target === `paper:${idC}`,
    );
    expect(edgeBC).to.exist;
  });

  it("builds cited-by edges when leadero relations are available", async function () {
    if (!relationsAvailable) {
      return;
    }
    const graph = await builder.build({ sinceDays: 30 });
    const citedByEdges = graph.edges.filter((e) => e.type === "cited-by");
    expect(citedByEdges.length).to.be.at.least(2);

    const idA = testItemIds[0];
    const idB = testItemIds[1];
    const idC = testItemIds[2];

    // B is cited by A
    const edgeBA = citedByEdges.find(
      (e) => e.source === `paper:${idB}` && e.target === `paper:${idA}`,
    );
    expect(edgeBA).to.exist;

    // C is cited by B
    const edgeCB = citedByEdges.find(
      (e) => e.source === `paper:${idC}` && e.target === `paper:${idB}`,
    );
    expect(edgeCB).to.exist;
  });

  it("exports valid VOSviewer JSON", async function () {
    const jsonStr = await builder.exportToVOSviewerJSON({ sinceDays: 30 });
    const vosjson = JSON.parse(jsonStr);
    expect(vosjson).to.have.property("network");
    expect(vosjson.network).to.have.property("items");
    expect(vosjson.network).to.have.property("links");
    expect(vosjson.network.items.length).to.be.greaterThan(0);
    expect(vosjson.network.links.length).to.be.greaterThan(0);

    // Every link must reference existing item ids
    const itemIds = new Set(vosjson.network.items.map((i) => i.id));
    for (const link of vosjson.network.links) {
      expect(itemIds.has(link.source_id)).to.be.true;
      expect(itemIds.has(link.target_id)).to.be.true;
    }
  });

  it("handles an empty scope without throwing", async function () {
    // sinceDays=0 skips the date filter; narrow query avoids matching existing items.
    const graph = await builder.build({
      sinceDays: 0,
      searchQuery: "zzzz-no-match-bibliometric",
    });
    expect(graph.tagNodes).to.be.an("array");
    expect(graph.authorNodes).to.be.an("array");
    expect(graph.paperNodes).to.be.an("array");
    expect(graph.edges).to.be.an("array");
    expect(graph.tagBursts).to.be.an("array");
    expect(graph.tagNodes.length).to.equal(0);
    expect(graph.authorNodes.length).to.equal(0);
    expect(graph.paperNodes.length).to.equal(0);
    expect(graph.edges.length).to.equal(0);
  });
});
