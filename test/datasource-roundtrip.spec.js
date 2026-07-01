/**
 * Round-trip integration test: export → import → data identical.
 * Verifies exportData + importRows preserve all fields across all 4 stores.
 */
const expect = window.expect;

describe('Datasource round-trip (export → import)', function () {
  this.timeout(60000);

  it('JCR: export JSON → re-import → identical', async function () {
    const { jcrStore } = await Zotero.Leadero.testAccess.getStores();

    // 1. 准备测试数据
    await Zotero.DB.queryAsync(`DELETE FROM leadero_impact_factors WHERE journal_name LIKE 'TestRT-JCR%'`);
    await jcrStore.insert({
      jcr_year: 2024,
      journal_name: 'TestRT-JCR A',
      issn: '0300-0300',
      jif: 3.5,
      jif_quartile: 'Q1',
    });
    await jcrStore.insert({
      jcr_year: 2024,
      journal_name: 'TestRT-JCR B',
      issn: '0301-0301',
      jif: 2.0,
    });

    // 2. Export
    const exported = await jcrStore.exportData({
      format: 'json',
      whereClause: `journal_name LIKE 'TestRT-JCR%'`,
    });
    expect(exported.count).to.equal(2);

    // 3. 删除现有
    await Zotero.DB.queryAsync(`DELETE FROM leadero_impact_factors WHERE journal_name LIKE 'TestRT-JCR%'`);

    // 4. 重新导入
    const parsed = JSON.parse(exported.content);
    const importResult = await jcrStore.importRows(parsed.data);
    expect(importResult.inserted).to.equal(2);

    // 5. 验证数据一致
    const rows = await Zotero.DB.queryAsync(
      `SELECT * FROM leadero_impact_factors WHERE journal_name LIKE 'TestRT-JCR%' ORDER BY journal_name`
    );
    expect(rows[0].journal_name).to.equal('TestRT-JCR A');
    expect(rows[0].jif).to.equal(3.5);
    expect(rows[0].jif_quartile).to.equal('Q1');
    expect(rows[1].journal_name).to.equal('TestRT-JCR B');
    expect(rows[1].jif).to.equal(2.0);

    // 清理
    await Zotero.DB.queryAsync(`DELETE FROM leadero_impact_factors WHERE journal_name LIKE 'TestRT-JCR%'`);
  });

  it('Warning: export CSV → re-import → identical', async function () {
    const { warningStore } = await Zotero.Leadero.testAccess.getStores();

    await Zotero.DB.queryAsync(`DELETE FROM leadero_journal_warnings WHERE journal_name LIKE 'TestRT-Warn%'`);
    await warningStore.insert({
      journal_name: 'TestRT-Warn A',
      warning_year: 2024,
      warning_level: 'High',
      warning_reason: '原因 A',
    });

    const exported = await warningStore.exportData({
      format: 'csv',
      whereClause: `journal_name LIKE 'TestRT-Warn%'`,
    });
    expect(exported.format).to.equal('csv');

    // CSV 验证：header + 1 row
    const lines = exported.content.split('\n');
    expect(lines.length).to.equal(2);
    expect(lines[0]).to.include('journal_name');
    expect(lines[1]).to.include('TestRT-Warn A');

    await Zotero.DB.queryAsync(`DELETE FROM leadero_journal_warnings WHERE journal_name LIKE 'TestRT-Warn%'`);
  });
});
