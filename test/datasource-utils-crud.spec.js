/**
 * utils/crud.ts integration tests.
 *
 * Tests use leadero_impact_factors (JCR table) as the target since it has
 * a clear (jcr_year, issn) UNIQUE constraint and year-column semantics.
 */
const expect = window.expect;

describe('crud utils — insertRecord', function () {
  this.timeout(30000);

  beforeEach(async function () {
    await Zotero.DB.queryAsync(`DELETE FROM leadero_impact_factors WHERE journal_name LIKE 'Test%Insert%'`);
  });

  it('inserts a record when key does not exist', async function () {
    const { insertRecord } = await Zotero.Leadero.testAccess.getCrudUtils();
    const result = await insertRecord({
      tableName: 'leadero_impact_factors',
      columns: ['jcr_year', 'journal_name', 'issn', 'jif'],
      record: { jcr_year: 2024, journal_name: 'Test Insert A', issn: '0001-0001', jif: 3.5 },
      keyColumns: ['jcr_year', 'journal_name'],
      yearColumn: 'jcr_year',
    });
    expect(result.status).to.equal('inserted');
    expect(result.id).to.be.a('number');

    const rows = await Zotero.DB.queryAsync(
      `SELECT * FROM leadero_impact_factors WHERE journal_name = 'Test Insert A'`
    );
    expect(rows.length).to.equal(1);
  });

  it('returns already-exists when key exists (no overwrite)', async function () {
    const { insertRecord } = await Zotero.Leadero.testAccess.getCrudUtils();
    // First insert succeeds
    await insertRecord({
      tableName: 'leadero_impact_factors',
      columns: ['jcr_year', 'journal_name', 'issn', 'jif'],
      record: { jcr_year: 2024, journal_name: 'Test Insert B', issn: '0002-0002', jif: 1.0 },
      keyColumns: ['jcr_year', 'journal_name'],
      yearColumn: 'jcr_year',
    });
    // Second insert with same key returns already-exists, original untouched
    const result = await insertRecord({
      tableName: 'leadero_impact_factors',
      columns: ['jcr_year', 'journal_name', 'issn', 'jif'],
      record: { jcr_year: 2024, journal_name: 'Test Insert B', issn: '0002-0002', jif: 99.9 },
      keyColumns: ['jcr_year', 'journal_name'],
      yearColumn: 'jcr_year',
    });
    expect(result.status).to.equal('already-exists');
    expect(result.existingId).to.be.a('number');

    const rows = await Zotero.DB.queryAsync(
      `SELECT jif FROM leadero_impact_factors WHERE journal_name = 'Test Insert B'`
    );
    expect(rows[0].jif).to.equal(1.0); // 未被覆盖
  });
});
