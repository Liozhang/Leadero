describe('DB primitive diagnostic', function () {
  it('raw queryAsync INSERT returns nothing', async function () {
    await Zotero.DB.queryAsync(`CREATE TABLE IF NOT EXISTS diag_raw (id INTEGER PRIMARY KEY AUTOINCREMENT, val TEXT)`);
    const insertResult = await Zotero.DB.queryAsync(`INSERT INTO diag_raw (val) VALUES (?)`, ['raw']);
    Zotero.debug(`[DIAG] insertResult type=${typeof insertResult}`);
    const rows = await Zotero.DB.queryAsync(`SELECT last_insert_rowid() AS lid`);
    Zotero.debug(`[DIAG] last_insert_rowid rows count=${rows?.length}`);
    const all = await Zotero.DB.queryAsync(`SELECT * FROM diag_raw`);
    Zotero.debug(`[DIAG] all count=${all?.length}`);
    await Zotero.DB.queryAsync(`DROP TABLE diag_raw`);
  });

  it('executeTransaction roundtrip', async function () {
    await Zotero.DB.queryAsync(`CREATE TABLE IF NOT EXISTS diag_txn2 (id INTEGER PRIMARY KEY AUTOINCREMENT, val TEXT)`);
    let insertedId = null;
    await Zotero.DB.executeTransaction(async () => {
      await Zotero.DB.queryAsync(`INSERT INTO diag_txn2 (val) VALUES (?)`, ['txn']);
      const rows = await Zotero.DB.queryAsync(`SELECT last_insert_rowid() AS lid`);
      insertedId = rows?.[0]?.lid;
      Zotero.debug(`[DIAG] txn insertedId=${insertedId} type=${typeof insertedId}`);
    });
    Zotero.debug(`[DIAG] txn completed, insertedId=${insertedId}`);
    const all = await Zotero.DB.queryAsync(`SELECT * FROM diag_txn2`);
    Zotero.debug(`[DIAG] txn all count=${all?.length}`);
    await Zotero.DB.queryAsync(`DROP TABLE diag_txn2`);
  });
});
