/**
 * EventStore — unified tracking event stream.
 *
 * Verifies add/list, the `digested` research-backflow anchor (the core T7
 * mechanism), read-state mutations, and JSON detail round-trip.
 *
 * Depends on TrackingSchema tables + a leadero_entities row for the FK.
 */

describe('Unified Tracking — EventStore', function () {
  this.timeout(30000);

  let EventStore;
  let entityId;

  before(async function () {
    EventStore = (await import('../src/core/tracking/EventStore.js')).default;
    const { default: trackingSchema } = await import(
      '../src/core/tracking/schema/TrackingSchema.js'
    );
    await trackingSchema.initialize();
    await EventStore.initialize();
  });

  beforeEach(async function () {
    await Zotero.DB.queryAsync(`DELETE FROM leadero_tracking_events`);
    await Zotero.DB.queryAsync(`DELETE FROM leadero_theme_entities`);
    await Zotero.DB.queryAsync(`DELETE FROM leadero_themes`);
    await Zotero.DB.queryAsync(`DELETE FROM leadero_entities`);
    // Create a parent entity for the FK.
    await Zotero.DB.queryAsync(
      `INSERT INTO leadero_entities (kind, name) VALUES ('person', 'Event Test Entity')`,
    );
    const rows = await Zotero.DB.queryAsync(
      `SELECT id FROM leadero_entities WHERE name = 'Event Test Entity' ORDER BY id DESC LIMIT 1`,
    );
    entityId = (((rows ?? [])[0]) || {}).id;
    expect(entityId, 'parent entity id must exist').to.be.ok;
  });

  afterEach(async function () {
    await Zotero.DB.queryAsync(`DELETE FROM leadero_tracking_events`);
    await Zotero.DB.queryAsync(`DELETE FROM leadero_entities`);
  });

  it('add + get round-trips fields including JSON detail', async function () {
    try {
      const id = await EventStore.add({
        entityId,
        strategyIdx: 0,
        changeType: 'new_publication',
        summary: 'New paper detected',
        detail: {
          paper: { title: 'Test Paper', doi: '10.1000/test', year: 2026 },
          sources: ['orcid', 'openalex_author'],
        },
        detectedAt: 1700000000000,
        importance: 'high',
      });
      expect(id, 'add returns id').to.be.ok;

      const evt = await EventStore.get(id);
      expect(evt.changeType).to.equal('new_publication');
      expect(evt.summary).to.equal('New paper detected');
      expect(evt.importance).to.equal('high');
      expect(evt.read, 'new events are unread').to.equal(false);
      expect(evt.digested, 'new events are undigested').to.equal(false);
      expect(evt.detail.paper.doi, 'JSON detail round-trips').to.equal('10.1000/test');
      expect(evt.detail.sources, 'array detail round-trips').to.deep.equal(['orcid', 'openalex_author']);
    } catch (e) {
      expect(false, `failed: ${e instanceof Error ? e.message : String(e)}`).to.equal(true);
    }
  });

  it('addMany inserts multiple events in one transaction', async function () {
    try {
      const ids = await EventStore.addMany([
        { entityId, strategyIdx: 0, changeType: 'content', summary: 'change 1', detectedAt: 1 },
        { entityId, strategyIdx: 0, changeType: 'content', summary: 'change 2', detectedAt: 2 },
        { entityId, strategyIdx: 0, changeType: 'content', summary: 'change 3', detectedAt: 3 },
      ]);
      expect(ids, '3 ids returned').to.have.lengthOf(3);

      const events = await EventStore.listByEntity(entityId);
      expect(events, '3 events stored').to.have.lengthOf(3);
    } catch (e) {
      expect(false, `failed: ${e instanceof Error ? e.message : String(e)}`).to.equal(true);
    }
  });

  it('listByEntity orders newest-first; unreadOnly filters', async function () {
    try {
      await EventStore.add({ entityId, strategyIdx: 0, changeType: 'content', summary: 'old', detectedAt: 100 });
      await EventStore.add({ entityId, strategyIdx: 0, changeType: 'content', summary: 'new', detectedAt: 200 });

      const all = await EventStore.listByEntity(entityId);
      expect(all[0].summary, 'newest first').to.equal('new');
      expect(all[1].summary).to.equal('old');

      await EventStore.markRead(all[0].id);
      const unread = await EventStore.listByEntity(entityId, { unreadOnly: true });
      expect(unread, 'only the unread one').to.have.lengthOf(1);
      expect(unread[0].summary).to.equal('old');
    } catch (e) {
      expect(false, `failed: ${e instanceof Error ? e.message : String(e)}`).to.equal(true);
    }
  });

  it('★ digested backflow: listUndigested + markDigested closes the loop (T7 anchor)', async function () {
    try {
      // Three undigested events.
      const id1 = await EventStore.add({ entityId, strategyIdx: 0, changeType: 'content', summary: 'e1', detectedAt: 100 });
      const id2 = await EventStore.add({ entityId, strategyIdx: 0, changeType: 'content', summary: 'e2', detectedAt: 200 });
      const id3 = await EventStore.add({ entityId, strategyIdx: 0, changeType: 'content', summary: 'e3', detectedAt: 300 });

      // Research reads undigested, oldest-first.
      const before = await EventStore.listUndigested();
      expect(before, '3 undigested').to.have.lengthOf(3);
      expect(before[0].summary, 'oldest first for chronology').to.equal('e1');

      // Mark first two as digested (consumed by research).
      await EventStore.markDigested([id1, id2]);

      const after = await EventStore.listUndigested();
      expect(after, '1 remains undigested').to.have.lengthOf(1);
      expect(after[0].id).to.equal(id3);

      // digested flag persists on re-read.
      const e1 = await EventStore.get(id1);
      expect(e1.digested, 'e1 now digested').to.equal(true);
      expect(e1.read, 'digested != read (separate concerns)').to.equal(false);
    } catch (e) {
      expect(false, `failed: ${e instanceof Error ? e.message : String(e)}`).to.equal(true);
    }
  });

  it('listUndigested scopes by entityIds and since', async function () {
    try {
      // Second entity.
      await Zotero.DB.queryAsync(
        `INSERT INTO leadero_entities (kind, name) VALUES ('person', 'Other Entity')`,
      );
      const otherRows = await Zotero.DB.queryAsync(
        `SELECT id FROM leadero_entities WHERE name = 'Other Entity' ORDER BY id DESC LIMIT 1`,
      );
      const otherId = (((otherRows ?? [])[0]) || {}).id;

      await EventStore.add({ entityId, strategyIdx: 0, changeType: 'content', summary: 'mine-old', detectedAt: 100 });
      await EventStore.add({ entityId, strategyIdx: 0, changeType: 'content', summary: 'mine-new', detectedAt: 500 });
      await EventStore.add({ entityId: otherId, strategyIdx: 0, changeType: 'content', summary: 'other', detectedAt: 300 });

      // Scope to main entity only.
      const scoped = await EventStore.listUndigested({ entityIds: [entityId] });
      expect(scoped, 'excludes other entity').to.have.lengthOf(2);
      expect(scoped.map(e => e.summary)).to.not.include('other');

      // Scope + since.
      const sinceScoped = await EventStore.listUndigested({ entityIds: [entityId], since: 200 });
      expect(sinceScoped, 'since filters old').to.have.lengthOf(1);
      expect(sinceScoped[0].summary).to.equal('mine-new');
    } catch (e) {
      expect(false, `failed: ${e instanceof Error ? e.message : String(e)}`).to.equal(true);
    }
  });

  it('unreadCount + markAllRead work across entities', async function () {
    try {
      await Zotero.DB.queryAsync(
        `INSERT INTO leadero_entities (kind, name) VALUES ('person', 'Entity B')`,
      );
      const bRows = await Zotero.DB.queryAsync(
        `SELECT id FROM leadero_entities WHERE name = 'Entity B' ORDER BY id DESC LIMIT 1`,
      );
      const bId = (((bRows ?? [])[0]) || {}).id;

      await EventStore.add({ entityId, strategyIdx: 0, changeType: 'content', summary: 'a1', detectedAt: 1 });
      await EventStore.add({ entityId: bId, strategyIdx: 0, changeType: 'content', summary: 'b1', detectedAt: 2 });

      expect(await EventStore.unreadCount(), '2 unread').to.equal(2);
      await EventStore.markAllRead();
      expect(await EventStore.unreadCount(), 'all read').to.equal(0);
    } catch (e) {
      expect(false, `failed: ${e instanceof Error ? e.message : String(e)}`).to.equal(true);
    }
  });
});
