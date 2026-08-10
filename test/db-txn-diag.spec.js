describe('DB transaction diagnostic', function () {
  it('executeTransaction + last_insert_rowid', async function () {
    await Zotero.DB.queryAsync(`CREATE TABLE IF NOT EXISTS diag_txn (id INTEGER PRIMARY KEY AUTOINCREMENT, val TEXT)`);
    Zotero.debug('[DIAG] table created');

    await Zotero.DB.executeTransaction(async () => {
      await Zotero.DB.queryAsync(`INSERT INTO diag_txn (val) VALUES (?)`, ['hello']);
      Zotero.debug('[DIAG] insert done');
      const rows = await Zotero.DB.queryAsync(`SELECT last_insert_rowid() AS lid`);
      Zotero.debug(`[DIAG] rows count=${rows?.length}`);
    });

    const all = await Zotero.DB.queryAsync(`SELECT * FROM diag_txn`);
    Zotero.debug(`[DIAG] all count=${all?.length}`);
    await Zotero.DB.queryAsync(`DROP TABLE diag_txn`);
  });
});
