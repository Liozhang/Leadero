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

describe('atomic tool: read-file', function () {
  this.timeout(15000);

  it('reads UTF-8 file content', async function () {
    const { readFile } = await Zotero.Leadero.testAccess.getAtomicTools();
    // 写入临时文件再读
    const tmpPath = PathUtils.join(Zotero.DataDirectory.dir, 'leadero-test-read-file.txt');
    await IOUtils.writeUTF8(tmpPath, 'Hello\nWorld');
    const result = await readFile({ path: tmpPath });
    expect(result.success).to.equal(true);
    expect(result.content).to.equal('Hello\nWorld');
    await IOUtils.remove(tmpPath);
  });

  it('strips UTF-8 BOM automatically', async function () {
    const { readFile } = await Zotero.Leadero.testAccess.getAtomicTools();
    const tmpPath = PathUtils.join(Zotero.DataDirectory.dir, 'leadero-test-bom.txt');
    // 写入带 BOM 的内容
    const bomBytes = new Uint8Array([0xEF, 0xBB, 0xBF, 0x48, 0x69]); // BOM + "Hi"
    await IOUtils.write(tmpPath, bomBytes);
    const result = await readFile({ path: tmpPath });
    expect(result.content).to.equal('Hi'); // BOM 被剥离
    await IOUtils.remove(tmpPath);
  });

  it('fails for non-existent path', async function () {
    const { readFile } = await Zotero.Leadero.testAccess.getAtomicTools();
    const result = await readFile({ path: 'D:/nonexistent/path/file.txt' });
    expect(result.success).to.equal(false);
    expect(result.error).to.equal('FILE_NOT_FOUND');
  });

  it('rejects non-absolute paths', async function () {
    const { readFile } = await Zotero.Leadero.testAccess.getAtomicTools();
    const result = await readFile({ path: 'relative/path.txt' });
    expect(result.success).to.equal(false);
    expect(result.error).to.equal('PATH_NOT_ABSOLUTE');
  });

  it('truncates content exceeding maxBytes', async function () {
    const { readFile } = await Zotero.Leadero.testAccess.getAtomicTools();
    const tmpPath = PathUtils.join(Zotero.DataDirectory.dir, 'leadero-test-large.txt');
    const big = 'A'.repeat(1000);
    await IOUtils.writeUTF8(tmpPath, big);
    const result = await readFile({ path: tmpPath, maxBytes: 100 });
    expect(result.truncated).to.equal(true);
    expect(result.content.length).to.equal(100);
    await IOUtils.remove(tmpPath);
  });

  it('rejects xlsx file extension', async function () {
    const { readFile } = await Zotero.Leadero.testAccess.getAtomicTools();
    const result = await readFile({ path: 'D:/fake/file.xlsx' });
    expect(result.success).to.equal(false);
    expect(result.error).to.equal('XLSX_NOT_SUPPORTED');
  });
});

describe('atomic tool: parse-csv', function () {
  this.timeout(15000);

  it('parses a CSV file into structured rows', async function () {
    const { parseCsvFile } = await Zotero.Leadero.testAccess.getAtomicTools();
    const tmpPath = PathUtils.join(Zotero.DataDirectory.dir, 'leadero-test-parse-csv.csv');
    await IOUtils.writeUTF8(tmpPath, 'name,age\nAlice,30\nBob,25');
    const result = await parseCsvFile({ path: tmpPath });
    expect(result.success).to.equal(true);
    expect(result.headers).to.deep.equal(['name', 'age']);
    expect(result.rows.length).to.equal(2);
    expect(result.rows[0]).to.deep.equal({ name: 'Alice', age: '30' });
    await IOUtils.remove(tmpPath);
  });

  it('respects explicit delimiter override', async function () {
    const { parseCsvFile } = await Zotero.Leadero.testAccess.getAtomicTools();
    const tmpPath = PathUtils.join(Zotero.DataDirectory.dir, 'leadero-test-sc.csv');
    await IOUtils.writeUTF8(tmpPath, 'name;age\nAlice;30');
    const result = await parseCsvFile({ path: tmpPath, delimiter: ';' });
    expect(result.rows[0]).to.deep.equal({ name: 'Alice', age: '30' });
    await IOUtils.remove(tmpPath);
  });

  it('rejects non-existent file', async function () {
    const { parseCsvFile } = await Zotero.Leadero.testAccess.getAtomicTools();
    const result = await parseCsvFile({ path: 'D:/nonexistent.csv' });
    expect(result.success).to.equal(false);
  });
});

describe('atomic tool: parse-json', function () {
  this.timeout(15000);

  it('parses a flat JSON array', async function () {
    const { parseJsonFile } = await Zotero.Leadero.testAccess.getAtomicTools();
    const tmpPath = PathUtils.join(Zotero.DataDirectory.dir, 'leadero-test-flat.json');
    await IOUtils.writeUTF8(tmpPath, '[{"a":1},{"a":2}]');
    const result = await parseJsonFile({ path: tmpPath });
    expect(result.success).to.equal(true);
    expect(result.summary.type).to.equal('array');
    expect(result.summary.length).to.equal(2);
    await IOUtils.remove(tmpPath);
  });

  it('extracts sub-section via jsonPointer', async function () {
    const { parseJsonFile } = await Zotero.Leadero.testAccess.getAtomicTools();
    const tmpPath = PathUtils.join(Zotero.DataDirectory.dir, 'leadero-test-nested.json');
    await IOUtils.writeUTF8(tmpPath, JSON.stringify({ year: 2024, data: [{ x: 1 }, { x: 2 }] }));
    const result = await parseJsonFile({ path: tmpPath, jsonPointer: '/data' });
    expect(result.summary.type).to.equal('array');
    expect(result.summary.length).to.equal(2);
    await IOUtils.remove(tmpPath);
  });

  it('fails for malformed JSON', async function () {
    const { parseJsonFile } = await Zotero.Leadero.testAccess.getAtomicTools();
    const tmpPath = PathUtils.join(Zotero.DataDirectory.dir, 'leadero-test-bad.json');
    await IOUtils.writeUTF8(tmpPath, '{ not valid json');
    const result = await parseJsonFile({ path: tmpPath });
    expect(result.success).to.equal(false);
    expect(result.error).to.equal('PARSE_FAILED');
    await IOUtils.remove(tmpPath);
  });
});

describe('atomic tool: validate-data', function () {
  this.timeout(15000);

  it('classifies JCR rows into 4 buckets', async function () {
    const { validateData } = await Zotero.Leadero.testAccess.getAtomicTools();
    const rows = [
      // ✅ valid: ISSN has no hyphen → no autoFix applied → goes to valid bucket
      { jcr_year: 2024, journal_name: 'Nature', issn: '12345678', jif: 38.1 },
      // 🔧 autoFixed: ISSN with hyphens → stripped
      { jcr_year: 2024, journal_name: 'Cell', issn: '0092-8674', jif: 41.6 },
      // ⚠️ needConfirm: year out of valid range (jcr schema has no
      // needConfirmChecks, so the only way to trigger needConfirm is via
      // yearColumn range violation)
      { jcr_year: 2050, journal_name: 'Science', issn: '0036-8075' },
      // ❌ rejected: journal_name empty
      { jcr_year: 2024, journal_name: '', issn: '0000-0000', jif: 1.0 },
    ];
    const result = await validateData({ target: 'jcr', rows });
    expect(result.summary.valid).to.equal(1);
    expect(result.summary.autoFixed).to.be.at.least(1); // Cell ISSN
    expect(result.summary.needConfirm).to.be.at.least(1); // Science year out of range
    expect(result.summary.rejected).to.equal(1); // empty journal_name
  });

  it('rejects malformed year (2026 → suggest 2024)', async function () {
    const { validateData } = await Zotero.Leadero.testAccess.getAtomicTools();
    const rows = [{ jcr_year: 2026, journal_name: 'X', issn: '0000-0000' }];
    const result = await validateData({ target: 'jcr', rows });
    expect(result.summary.needConfirm).to.be.at.least(1);
    expect(result.needConfirm[0].reason).to.include('year');
  });

  it('unknown target returns error', async function () {
    const { validateData } = await Zotero.Leadero.testAccess.getAtomicTools();
    const result = await validateData({ target: 'unknown', rows: [] });
    expect(result.success).to.equal(false);
    expect(result.error).to.equal('UNKNOWN_TARGET');
  });
});
