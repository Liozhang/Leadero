/**
 * Literature search journal metrics enrichment integration test.
 *
 * Verifies enrichJournalMetrics attaches JCR/CASS/Warning fields to articles
 * by ISSN, and silently no-ops on failure / missing data.
 *
 * Zotero 7 SQL safety: cleanup uses bound LIKE params.
 */
const expect = window.expect;

describe("literature search metrics enrichment", function () {
  this.timeout(30000);
  const TEST_PREFIX = "TestLitMetrics";

  afterEach(async function () {
    try {
      await Zotero.DB.queryAsync(
        `DELETE FROM leadero_impact_factors WHERE journal_name LIKE ?`,
        [`${TEST_PREFIX}%`],
      );
      await Zotero.DB.queryAsync(
        `DELETE FROM leadero_cass_quartiles WHERE journal_name LIKE ?`,
        [`${TEST_PREFIX}%`],
      );
      await Zotero.DB.queryAsync(
        `DELETE FROM leadero_journal_warnings WHERE journal_name LIKE ?`,
        [`${TEST_PREFIX}%`],
      );
    } catch {
      /* ignore */
    }
  });

  async function getEnrich() {
    return Zotero.Leadero.testAccess.getEnrichJournalMetrics();
  }

  it("attaches jif/quartile/cass/top fields by ISSN", async function () {
    const stores = await Zotero.Leadero.testAccess.getStores();
    await stores.jcrStore.insert({
      jcr_year: 2024,
      journal_name: `${TEST_PREFIX} J`,
      issn: "02000400",
      jif: 9.5,
      jif_quartile: "Q1",
    });
    await stores.cassStore.insert({
      cass_year: 2025,
      journal_name: `${TEST_PREFIX} J`,
      issn: "02000400",
      major_category: "计算机科学",
      major_quartile: 1,
      is_top: 1,
    });
    const enrich = await getEnrich();
    const articles = [{ issn: "0200-0400", journalName: `${TEST_PREFIX} J` }];
    await enrich(articles);
    expect(articles[0].jif).to.equal(9.5);
    expect(articles[0].jcrQuartile).to.equal("Q1");
    expect(articles[0].cassQuartile).to.equal(1);
    expect(articles[0].cassCategory).to.equal("计算机科学");
    expect(articles[0].cassIsTop).to.equal(true);
  });

  it("attaches warningLevel when journal name matches warning list", async function () {
    const stores = await Zotero.Leadero.testAccess.getStores();
    // DB 约定：journal_name 大写归一化（与 warning.json 生产数据一致，
    // WarningListStore.batchLookupWarnings 查询用 normalizeJournalName 大写匹配）
    await stores.warningStore.insert({
      journal_name: `${TEST_PREFIX.toUpperCase()} PREDATORY`,
      warning_year: 2025,
      warning_level: "论文工厂",
    });
    const enrich = await getEnrich();
    const articles = [{ journalName: `${TEST_PREFIX} Predatory` }];
    await enrich(articles);
    expect(articles[0].warningLevel).to.equal("论文工厂");
  });

  it("silently no-ops when article has no issn and no journalName", async function () {
    const enrich = await getEnrich();
    const articles = [{ title: "No identifiers" }];
    await enrich(articles);
    expect(articles[0].jif).to.be.undefined;
    expect(articles[0].jcrQuartile).to.be.undefined;
  });

  it("does not throw and leaves article intact when nothing matches", async function () {
    const enrich = await getEnrich();
    const articles = [
      { issn: "9999-9999", journalName: `${TEST_PREFIX} NoMatch` },
    ];
    await enrich(articles);
    expect(articles[0].jif).to.be.undefined;
    expect(articles[0].issn).to.equal("9999-9999");
  });
});
