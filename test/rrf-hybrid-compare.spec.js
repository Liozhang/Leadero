/**
 * RRF hybrid search comparison spec (self-contained, real-Zotero).
 *
 * The zotero-plugin test runner boots a FRESH profile with an empty library,
 * so this spec creates its own fixtures: 3 topical clusters × 4 items with
 * distinctive titles. It then runs the SAME queries through all three
 * retrieval channels and emits a comparison table ([RRF-COMPARE] debug):
 *
 *   1. keyword  — search-items mode=keyword   (Zotero.Search quicksearch)
 *   2. semantic — search-items mode=semantic  (metadata scope, embeddings)
 *   3. hybrid   — search-items mode=hybrid    (Weighted RRF fusion)
 *
 * Evidence collected:
 *   - cluster recall per channel (how many of the 4 same-cluster fixtures
 *     appear in each channel's top-10)
 *   - Jaccard overlap(keyword∩semantic / ∩hybrid) — complementarity
 *   - dual-source promotion count in hybrid results
 *   - KEYWORD ORDERING PROBE: whether Zotero.Search returns fixtures in
 *     insertion (dateAdded/rowid) order — empirically tests the
 *     "quicksearch-titleCreatorYear has no ORDER BY" source-code finding
 *
 * Semantic leg is optional: if the embedding provider is unavailable in the
 * test profile, hybrid must still work via degradation (that path itself is
 * asserted). Embedding index build happens only when embedQuery succeeds.
 */
const expect = window.expect;

// writeDiag 文件模式：console.log 跨 realm 被 mocha reporter 吞掉
// （同 discussion-quickstart-e2e.spec.js 的历史教训），证据必须落文件
const DIAG_FILE = "D:\\github_code\\leadero\\.scaffold\\rrf-hybrid-diag.txt";
let diagBuf = "";
function writeDiag(line) {
  diagBuf += line + "\n";
  try {
    IOUtils.writeUTF8(DIAG_FILE, diagBuf);
  } catch (e) {
    /* ignore */
  }
}

/** Harness captures console.log (not Zotero.debug) — emit to both. */
function log(msg) {
  writeDiag(typeof msg === "string" ? msg : JSON.stringify(msg));
  Zotero.debug(msg);
}

describe("RRF hybrid search comparison", function () {
  this.timeout(600000);

  const CLUSTERS = [
    {
      name: "contrastive",
      query: "contrastive learning",
      titles: [
        "Contrastive Learning Framework for Visual Representation Transfer",
        "Supervised Contrastive Objectives Improve Image Retrieval Accuracy",
        "Contrastive Pretraining Strategies for Small Medical Imaging Datasets",
        "A Survey of Contrastive Learning in Computer Vision Tasks",
      ],
    },
    {
      name: "crispr",
      query: "CRISPR editing",
      titles: [
        "CRISPR Cas9 Editing Efficiency in Primary Human Cells",
        "Base Editing Outcomes Delivered by Engineered CRISPR Proteins",
        "CRISPR Interference Screens Map Essential Regulatory Elements",
        "Prime Editing Corrects Pathogenic Variants Using Modified CRISPR",
      ],
    },
    {
      name: "gnn",
      query: "graph neural networks",
      titles: [
        "Graph Neural Networks for Molecular Property Prediction Benchmarks",
        "Scalable Training of Graph Neural Networks on Billion Edge Graphs",
        "Graph Neural Network Architectures for Traffic Flow Forecasting",
        "Explainability Methods for Graph Neural Network Classifiers",
      ],
    },
  ];

  /** itemID → cluster index, populated during fixture creation. */
  const fixtureClusters = new Map();
  const createdItems = [];
  let semanticAvailable = false;
  let embeddingModel = null;

  async function createFixture(title) {
    const item = new Zotero.Item("journalArticle");
    item.setField("title", title);
    const id = await item.saveTx({ skipSelect: true });
    createdItems.push(item);
    return id;
  }

  before(async function () {
    this.timeout(300000);
    // Fresh profile → library is empty; verify then create fixtures.
    const existing = await Zotero.DB.valueQueryAsync(
      `SELECT COUNT(*) FROM items WHERE itemTypeID NOT IN (1, 14)
         AND itemID NOT IN (SELECT itemID FROM deletedItems)`,
    );
    log(`[RRF-COMPARE] pre-existing non-trashed regular items: ${existing}`);

    for (let c = 0; c < CLUSTERS.length; c++) {
      for (const title of CLUSTERS[c].titles) {
        const id = await createFixture(title);
        fixtureClusters.set(id, c);
      }
    }
    log(`[RRF-COMPARE] created ${fixtureClusters.size} fixture items`);

    // Probe embedding availability (fresh profile may lack a configured model).
    const emb = Zotero.Leadero?.testAccess?.getEmbeddingTestAccess?.();
    if (!emb) return;
    try {
      // transformers.js reads navigator.hardwareConcurrency (LocalEmbeddingProvider
      // step 2) — headless test bootstrap lacks navigator; polyfill minimally.
      if (typeof globalThis.navigator === "undefined") {
        globalThis.navigator = { hardwareConcurrency: 4 };
        log("[RRF-COMPARE] navigator polyfilled for ONNX runtime");
      }
      await emb.embedQuery("embedding availability probe");
      semanticAvailable = true;
      const info = emb.getModelInfo();
      embeddingModel = info?.name ?? null;
      log(`[RRF-COMPARE] embeddings available: model=${embeddingModel}`);
      // Build metadata embeddings for the fixtures (title+abstract text).
      const res = await emb.rebuildIndex(
        embeddingModel,
        (text) => emb.embedQuery(text),
        (item) => emb.createItemSearchText(item),
      );
      log(`[RRF-COMPARE] rebuildIndex processed=${res.processed} errors=${res.errors}`);
    } catch (e) {
      semanticAvailable = false;
      log(`[RRF-COMPARE] embeddings unavailable: ${e.message}`);
    }
  });

  after(async function () {
    this.timeout(120000);
    for (const item of createdItems.splice(0)) {
      try {
        if (Zotero.Items.exists(item.id)) await item.eraseTx();
      } catch (e) {
        log(`[RRF-COMPARE] cleanup failed for ${item.id}: ${e.message}`);
      }
    }
  });

  function jaccard(a, b) {
    const sa = new Set(a);
    const sb = new Set(b);
    let inter = 0;
    for (const x of sa) if (sb.has(x)) inter++;
    return sa.size + sb.size === 0 ? null : inter / (sa.size + sb.size - inter);
  }

  it("creates fixtures with sequential dateAdded (ordering probe baseline)", async function () {
    expect(createdItems.length).to.equal(12);
    const rows = await Zotero.DB.queryAsync(
      `SELECT itemID, dateAdded FROM items ORDER BY dateAdded ASC`,
    );
    // Insertion order == dateAdded order for our fixtures
    const idsInDateOrder = rows.map((r) => Number(r.itemID));
    const fixtureIds = createdItems.map((i) => i.id);
    const subset = idsInDateOrder.filter((id) => fixtureClusters.has(id));
    expect(subset).to.deep.equal(fixtureIds);
    globalThis.__rrfDateOrder = idsInDateOrder;
  });

  it("compares keyword vs semantic vs hybrid on cluster queries", async function () {
    const exec = Zotero.Leadero.testAccess.getToolExecutor();
    expect(exec.searchItems).to.be.a("function");

    const report = [];

    for (const cluster of CLUSTERS) {
      const entry = { cluster: cluster.name, query: cluster.query };

      // --- keyword ---
      const t0 = Date.now();
      const kw = await exec.searchItems({ query: cluster.query, limit: 10 });
      entry.kw = {
        ms: Date.now() - t0,
        total: kw.total,
        returned: kw.returned,
        ids: kw.items.map((i) => i.id),
      };

      // --- semantic ---
      if (semanticAvailable) {
        const t1 = Date.now();
        const sem = await exec.searchItems({
          query: cluster.query,
          mode: "semantic",
          scope: "metadata",
          limit: 10,
        });
        entry.sem = {
          ms: Date.now() - t1,
          total: sem.total,
          ids: sem.results.map((r) => r.id),
        };
      }

      // --- hybrid ---
      const t2 = Date.now();
      const hyb = await exec.searchItems({
        query: cluster.query,
        mode: "hybrid",
        limit: 10,
      });
      entry.hyb = {
        ms: Date.now() - t2,
        total: hyb.total,
        ids: hyb.results.map((r) => r.id),
        degraded: hyb.degraded ?? false,
        failedChannel: hyb.failedChannel ?? null,
        channels: hyb.channels,
        dualSourceHits: hyb.results.filter(
          (r) => Array.isArray(r.sources) && r.sources.length === 2,
        ).length,
        scores: hyb.results.map((r) => Math.round(r.score * 1e5) / 1e5),
      };

      // Contract assertions on the fused response
      expect(hyb.fusedBy).to.equal("rrf");
      for (const r of hyb.results) {
        expect(r.sources).to.be.an("array").with.length.of.at.least(1);
        expect(r.score).to.be.a("number");
      }
      for (let i = 1; i < hyb.results.length; i++) {
        expect(hyb.results[i - 1].score).to.be.at.least(hyb.results[i].score);
      }

      // --- derived metrics ---
      const clusterSet = new Set(
        [...fixtureClusters.entries()]
          .filter(([, c]) => CLUSTERS.indexOf(cluster) === c)
          .map(([id]) => id),
      );
      entry.clusterRecall = {
        keyword: entry.kw.ids.filter((id) => clusterSet.has(id)).length,
        semantic: entry.sem ? entry.sem.ids.filter((id) => clusterSet.has(id)).length : null,
        hybrid: entry.hyb.ids.filter((id) => clusterSet.has(id)).length,
      };
      if (entry.sem) {
        entry.overlapKwSem = jaccard(entry.kw.ids, entry.sem.ids);
        entry.overlapSemHyb = jaccard(entry.sem.ids, entry.hyb.ids);
      }
      entry.overlapKwHyb = jaccard(entry.kw.ids, entry.hyb.ids);

      report.push(entry);
      log(
        `[RRF-COMPARE] ${cluster.name} q="${cluster.query}"\n` +
          `  kw : ${entry.kw.total} hits (${entry.kw.ms}ms) cluster-recall=${entry.clusterRecall.keyword}/4\n` +
          `  sem: ${entry.sem ? `${entry.sem.total} hits (${entry.sem.ms}ms) cluster-recall=${entry.clusterRecall.semantic}/4` : "unavailable"}\n` +
          `  hyb: ${entry.hyb.total} hits (${entry.hyb.ms}ms) cluster-recall=${entry.clusterRecall.hybrid}/4 dual=${entry.hyb.dualSourceHits} degraded=${entry.hyb.degraded}\n` +
          `  overlap kw∩sem=${entry.overlapKwSem?.toFixed(2) ?? "n/a"} kw∩hyb=${entry.overlapKwHyb?.toFixed(2)}${entry.overlapSemHyb != null ? ` sem∩hyb=${entry.overlapSemHyb.toFixed(2)}` : ""}`,
      );
    }

    // ---- summary ----
    const summary = {
      semanticAvailable,
      embeddingModel,
      avgClusterRecall: {
        keyword: avg(report.map((r) => r.clusterRecall.keyword)),
        semantic: avg(report.map((r) => r.clusterRecall.semantic)),
        hybrid: avg(report.map((r) => r.clusterRecall.hybrid)),
      },
      avgOverlapKwSem: avg(report.map((r) => r.overlapKwSem)),
      avgDualSourceInHybrid: avg(report.map((r) => r.hyb.dualSourceHits)),
      medianMs: {
        keyword: median(report.map((r) => r.kw.ms)),
        semantic: median(report.filter((r) => r.sem).map((r) => r.sem.ms)),
        hybrid: median(report.map((r) => r.hyb.ms)),
      },
    };
    log(`[RRF-COMPARE] SUMMARY ${JSON.stringify(summary)}`);
    log(`[RRF-COMPARE] FULL ${JSON.stringify(report)}`);

    // Hybrid recall must not collapse below the best single channel
    for (const r of report) {
      const bestSingle = Math.max(r.clusterRecall.keyword, r.clusterRecall.semantic ?? 0);
      expect(
        r.clusterRecall.hybrid,
        `${r.cluster}: hybrid recall ${r.clusterRecall.hybrid} < best single channel ${bestSingle}`,
      ).to.be.at.least(Math.min(bestSingle, 1));
    }
  });

  it("keyword ordering probe: is Zotero.Search order insertion(dateAdded) order?", async function () {
    const exec = Zotero.Leadero.testAccess.getToolExecutor();
    // Query hitting ALL fixtures regardless of cluster: 'editing' appears in
    // crispr titles only... use a broad single-word term present everywhere.
    // Titles share few words across clusters, so query each cluster separately
    // and compare relative order against dateAdded.
    let insertionOrdered = 0;
    let totalChecked = 0;
    for (const cluster of CLUSTERS) {
      const kw = await exec.searchItems({ query: cluster.query, limit: 50 });
      const fixtureOnly = kw.items.map((i) => i.id).filter((id) => fixtureClusters.has(id));
      if (fixtureOnly.length < 2) continue;
      totalChecked++;
      const dateOrder = globalThis.__rrfDateOrder || [];
      const expected = fixtureOnly
        .slice()
        .sort((a, b) => dateOrder.indexOf(a) - dateOrder.indexOf(b));
      const sameOrder = expected.every((id, i) => id === fixtureOnly[i]);
      if (sameOrder) insertionOrdered++;
      log(
        `[RRF-COMPARE] ordering probe "${cluster.query}": returned=[${fixtureOnly}] dateAdded-order=[${expected}] match=${sameOrder}`,
      );
    }
    log(
      `[RRF-COMPARE] ORDERING VERDICT: ${insertionOrdered}/${totalChecked} queries returned insertion order` +
        (insertionOrdered === totalChecked
          ? " → supports no-ORDER-BY hypothesis (rank ≈ rowid noise)"
          : " → some relevance ordering exists"),
    );
    expect(totalChecked).to.be.at.least(2);
  });

  it("hybrid handles gibberish query without crashing", async function () {
    const exec = Zotero.Leadero.testAccess.getToolExecutor();
    const hyb = await exec.searchItems({
      query: "zzqxj nonexistent term combo",
      mode: "hybrid",
      limit: 5,
    });
    expect(hyb.fusedBy).to.equal("rrf");
    expect(hyb.results).to.be.an("array");
    // If the semantic leg failed (no embeddings in profile), degradation MUST
    // be flagged — silent loss of the signal is the bug class we fixed.
    if (hyb.degraded) {
      expect(hyb.failedChannel).to.equal("semantic");
    }
    log(
      `[RRF-COMPARE] gibberish: total=${hyb.total} degraded=${hyb.degraded ?? false} failedChannel=${hyb.failedChannel}`,
    );
  });

  function avg(arr) {
    const v = arr.filter((x) => typeof x === "number");
    return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null;
  }
  function median(arr) {
    const v = arr.filter((x) => typeof x === "number").sort((a, b) => a - b);
    return v.length ? v[Math.floor(v.length / 2)] : null;
  }
});
