/**
 * csvParser unit tests.
 * Pure-function tests — no Zotero APIs required.
 */
const expect = window.expect;

describe('csvParser', function () {
  this.timeout(10000);

  it('parses simple CSV with header', async function () {
    const { parseCsvString } = await Zotero.Leadero.testAccess.getCsvParser();
    const result = parseCsvString('name,age\nAlice,30\nBob,25');
    expect(result.headers).to.deep.equal(['name', 'age']);
    expect(result.rows.length).to.equal(2);
    expect(result.rows[0]).to.deep.equal({ name: 'Alice', age: '30' });
  });

  it('handles quoted fields with embedded commas', async function () {
    const { parseCsvString } = await Zotero.Leadero.testAccess.getCsvParser();
    const result = parseCsvString('name,desc\n"Smith, John","Has, comma"');
    expect(result.rows[0]).to.deep.equal({ name: 'Smith, John', desc: 'Has, comma' });
  });

  it('handles multi-line quoted fields', async function () {
    const { parseCsvString } = await Zotero.Leadero.testAccess.getCsvParser();
    const csv = 'name,desc\n"Multi","Line 1\nLine 2"\n"X","Y"';
    const result = parseCsvString(csv);
    expect(result.rows.length).to.equal(2);
    expect(result.rows[0].desc).to.equal('Line 1\nLine 2');
  });

  it('auto-detects semicolon delimiter', async function () {
    const { parseCsvString } = await Zotero.Leadero.testAccess.getCsvParser();
    const result = parseCsvString('name;age\nAlice;30', { delimiter: 'auto' });
    expect(result.headers).to.deep.equal(['name', 'age']);
  });

  it('auto-detects tab delimiter', async function () {
    const { parseCsvString } = await Zotero.Leadero.testAccess.getCsvParser();
    const result = parseCsvString('name\tage\nAlice\t30', { delimiter: 'auto' });
    expect(result.headers).to.deep.equal(['name', 'age']);
  });

  it('strips UTF-8 BOM', async function () {
    const { parseCsvString } = await Zotero.Leadero.testAccess.getCsvParser();
    const result = parseCsvString('\uFEFFname,age\nAlice,30');
    expect(result.headers[0]).to.equal('name'); // 没有 BOM 前缀
  });

  it('skips blank lines', async function () {
    const { parseCsvString } = await Zotero.Leadero.testAccess.getCsvParser();
    const result = parseCsvString('name,age\nAlice,30\n\nBob,25\n');
    expect(result.rows.length).to.equal(2);
  });

  it('truncates when maxRows exceeded', async function () {
    const { parseCsvString } = await Zotero.Leadero.testAccess.getCsvParser();
    let csv = 'name\n';
    for (let i = 0; i < 100; i++) csv += `Row${i}\n`;
    const result = parseCsvString(csv, { maxRows: 50 });
    expect(result.rows.length).to.equal(50);
    expect(result.truncated).to.equal(true);
    expect(result.totalRows).to.equal(100);
  });

  it('returns empty for empty input', async function () {
    const { parseCsvString } = await Zotero.Leadero.testAccess.getCsvParser();
    const result = parseCsvString('');
    expect(result.headers).to.deep.equal([]);
    expect(result.rows).to.deep.equal([]);
  });
});
