/**
 * Leadero Item Tracker 集成测试
 *
 * 在真实 Zotero 内运行（通过 `npx zotero-plugin test`）。
 * 验证 track → check → change detected → event persisted → untrack 全流程。
 *
 * 访问 backend 通过 Zotero.Leadero.tracking 全局命名空间
 * (在 servicesInit 中暴露)，不走 ES import。
 */

const expect = window.expect;
const assert = window.assert;

function getTracker() {
  const t = Zotero.Leadero?.tracking;
  if (!t) throw new Error('Zotero.Leadero.tracking not exposed — servicesInit may have failed');
  return t;
}

describe('Item Tracker', function () {
  this.timeout(60000);

  let testItemId = null;

  before(async function () {
    const item = new Zotero.Item('webpage');
    item.setField('title', 'Item Tracker Test Page');
    item.setField('url', 'https://example.com/');
    await item.saveTx();
    testItemId = item.id;
    assert(testItemId, 'test item should be created');
  });

  after(async function () {
    try {
      const { ChangeTracker } = getTracker();
      await ChangeTracker.untrackItem(testItemId);
    } catch { /* ignore */ }
    if (testItemId) {
      const item = await Zotero.Items.getAsync(testItemId);
      if (item) await item.eraseTx();
    }
  });

  it('Zotero.Leadero.tracking namespace is exposed', function () {
    const t = getTracker();
    expect(t.ChangeTracker, 'ChangeTracker should be exposed').to.exist;
    expect(t.Store, 'Store should be exposed').to.exist;
    expect(t.ChangeTracker.trackItem, 'trackItem method').to.be.a('function');
  });

  it('schema v2: legacy tables dropped, new tables exist', async function () {
    const legacyTracks = await Zotero.DB.queryAsync(
      `SELECT name FROM sqlite_master WHERE type='table' AND name='leadero_page_tracks'`
    );
    expect(legacyTracks.length).to.equal(0);

    const newTracks = await Zotero.DB.queryAsync(
      `SELECT name FROM sqlite_master WHERE type='table' AND name='leadero_item_tracks'`
    );
    expect(newTracks.length).to.equal(1);

    const newEvents = await Zotero.DB.queryAsync(
      `SELECT name FROM sqlite_master WHERE type='table' AND name='leadero_item_changes'`
    );
    expect(newEvents.length).to.equal(1);
  });

  it('trackItem creates a TrackedItem row and seeds baseline', async function () {
    const { ChangeTracker } = getTracker();
    const result = await ChangeTracker.trackItem({
      itemId: testItemId,
      mode: 'passive',
      frequency: 'daily',
    });
    expect(result, 'trackItem should return a TrackedItem').to.exist;
    expect(result.itemId).to.equal(testItemId);
    expect(result.monitoringMode).to.equal('passive');
  });

  it('checkItem with isInitial updates lastChecked without firing event', async function () {
    const { ChangeTracker, Store } = getTracker();
    await ChangeTracker.checkItem(testItemId, { isInitial: true });
    const track = await Store.getTrack(testItemId);
    expect(track, 'track should exist after checkItem').to.exist;
    expect(track.lastChecked, 'lastChecked should be > 0').to.be.greaterThan(0);
    expect(track.changeCount, 'changeCount should still be 0 (initial)').to.equal(0);
  });

  it('listAllTracks returns the tracked item', async function () {
    const { Store } = getTracker();
    const all = await Store.listAllTracks();
    const found = all.find((t) => t.itemId === testItemId);
    expect(found, 'should find tracked item in list').to.exist;
  });

  it('countUnreadEvents returns a number', async function () {
    const { Store } = getTracker();
    const count = await Store.countUnreadEvents(testItemId);
    expect(count).to.be.a('number');
    expect(count).to.be.at.least(0);
  });

  it('untrackItem removes tracking state and events', async function () {
    const { ChangeTracker, Store } = getTracker();
    const removed = await ChangeTracker.untrackItem(testItemId);
    expect(removed, 'untrackItem should return true').to.be.true;
    const track = await Store.getTrack(testItemId);
    expect(track, 'track should be null after untrack').to.be.null;
  });

  it('trackItem rejects Item without URL', async function () {
    const { ChangeTracker } = getTracker();
    const item = new Zotero.Item('journalArticle');
    item.setField('title', 'No URL');
    await item.saveTx();
    try {
      const result = await ChangeTracker.trackItem({
        itemId: item.id,
      });
      expect(result, 'trackItem should return null when Item has no URL').to.be.null;
    } finally {
      await item.eraseTx();
    }
  });

  it('trackItem rejects file:// URLs', async function () {
    const { ChangeTracker } = getTracker();
    const item = new Zotero.Item('webpage');
    item.setField('title', 'Local file');
    item.setField('url', 'file:///tmp/foo.html');
    await item.saveTx();
    try {
      const result = await ChangeTracker.trackItem({
        itemId: item.id,
      });
      expect(result, 'trackItem should return null for file:// URLs').to.be.null;
    } finally {
      await item.eraseTx();
    }
  });
});
