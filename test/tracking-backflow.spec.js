/**
 * Tracking Backflow (T7) — injectIncrementalEvidence + EvidenceStore.archiveTrackingEvidence.
 *
 * Verifies the core research-backflow loop:
 *   1. Tracking events exist for a theme's entities (undigested).
 *   2. injectIncrementalEvidence creates real Zotero items for them.
 *   3. EvidenceStore.archiveTrackingEvidence writes citable evidence entries
 *      (parentItemId set, noteId=0 to avoid P1).
 *   4. Events are marked digested (never re-injected).
 *
 * Does NOT run a full Deep Research pipeline (too heavy); instead it calls the
 * same functions the afterInit hook calls, proving the data-flow contract.
 */

describe('Unified Tracking — Research Backflow (T7)', function () {
  this.timeout(30000);

  let EntityStore, EventStore, ThemeStore, injectFn, EvidenceStoreClass;

  before(async function () {
    EntityStore = (await import('../src/core/tracking/EntityStore.js')).default;
    EventStore = (await import('../src/core/tracking/EventStore.js')).default;
    ThemeStore = (await import('../src/core/tracking/ThemeStore.js')).default;
    injectFn = await import('../src/core/tracking/injectIncrementalEvidence.js');
    // EvidenceStore is a NAMED export (class), not a default singleton.
    EvidenceStoreClass = (await import('../src/core/research/EvidenceStore.js')).EvidenceStore;
    const { default: trackingSchema } = await import(
      '../src/core/tracking/schema/TrackingSchema.js'
    );
    await trackingSchema.initialize();
  });

  beforeEach(async function () {
    await Zotero.DB.queryAsync(`DELETE FROM leadero_tracking_events`);
    await Zotero.DB.queryAsync(`DELETE FROM leadero_theme_entities`);
    await Zotero.DB.queryAsync(`DELETE FROM leadero_themes`);
    await Zotero.DB.queryAsync(`DELETE FROM leadero_entities`);
  });

  afterEach(async function () {
    await Zotero.DB.queryAsync(`DELETE FROM leadero_tracking_events`);
    await Zotero.DB.queryAsync(`DELETE FROM leadero_theme_entities`);
    await Zotero.DB.queryAsync(`DELETE FROM leadero_themes`);
    await Zotero.DB.queryAsync(`DELETE FROM leadero_entities`);
  });

  it('injectIncrementalEvidence creates Zotero items for undigested events', async function () {
    try {
      // Setup: theme + entity + undigested event.
      await ThemeStore.create({ id: 'theme-bf1', name: 'BF Theme' });
      const entity = await EntityStore.create({ kind: 'person', name: 'BF Person' });
      await ThemeStore.attachEntity('theme-bf1', entity.id, true);
      await EventStore.add({
        entityId: entity.id, strategyIdx: 0,
        changeType: 'new_publication',
        summary: 'New paper: Attention Is All You Need',
        detail: { paper: { title: 'Attention Is All You Need', doi: '10.1000/att', year: 2017, journalName: 'NeurIPS' } },
        detectedAt: Date.now(), importance: 'high',
      });

      // Sanity: the event is queryable as undigested for this theme's entities.
      const entityIds = await ThemeStore.listEntityIds('theme-bf1');
      const undigested = await EventStore.listUndigested({ entityIds });
      expect(undigested, 'precondition: event is undigested').to.have.lengthOf(1);

      const result = await injectFn.injectIncrementalEvidence('theme-bf1');
      expect(result.injected, `one event injected (eventIds=${JSON.stringify(result.eventIds)})`).to.have.lengthOf(1);
      expect(result.injected[0].zoteroItemId, 'real item id created').to.be.above(0);
      expect(result.injected[0].title).to.include('Attention Is All You Need');

      // Clean up the created Zotero item.
      await Zotero.Items.erase(result.injected[0].zoteroItemId);
    } catch (e) {
      expect(false, `failed: ${e instanceof Error ? e.message : String(e)}`).to.equal(true);
    }
  });

  it('★ archiveTrackingEvidence writes entries with noteId=0 (P1-safe) + parentItemId (R9-safe)', async function () {
    try {
      // Create a real Zotero item to use as parentItemId.
      const item = new Zotero.Item('journalArticle');
      item.setField('title', 'Test Paper for Evidence');
      await item.saveTx();

      // Use a fresh EvidenceStore instance (not tied to a session).
      const store = new EvidenceStoreClass('test-backflow-session');

      store.archiveTrackingEvidence([{
        zoteroItemId: item.id,
        title: 'Test Paper for Evidence',
        excerpt: 'Test Paper for Evidence DOI: 10.1/x (tracking-detected new publication for new_publication)',
        source: 'tracking:new_publication',
      }]);

      const entries = store.getEntries();
      expect(entries, 'one evidence entry').to.have.lengthOf(1);
      const entry = entries[0];
      expect(entry.parentItemId, 'R9-safe: real parentItemId').to.equal(item.id);
      expect(entry.noteId, 'P1-safe: noteId is 0').to.equal(0);
      expect(entry.type).to.equal('imported');
      expect(entry.excerpt, 'R10-safe: substantial excerpt').to.be.ok;

      // Manifest should include the citation marker [[itemId:N]].
      const manifest = store.getManifestSummary(500);
      expect(manifest, 'manifest has citation marker').to.include(`[[itemId:${item.id}]]`);

      await Zotero.Items.erase(item.id);
    } catch (e) {
      expect(false, `failed: ${e instanceof Error ? e.message : String(e)}`).to.equal(true);
    }
  });

  it('markInjected sets digested=1 so events are not re-injected', async function () {
    try {
      await ThemeStore.create({ id: 'theme-bf2', name: 'BF Theme 2' });
      const entity = await EntityStore.create({ kind: 'person', name: 'BF Person 2' });
      await ThemeStore.attachEntity('theme-bf2', entity.id, true);
      const evtId = await EventStore.add({
        entityId: entity.id, strategyIdx: 0,
        changeType: 'new_publication', summary: 'evt',
        detectedAt: Date.now(),
      });

      const result = await injectFn.injectIncrementalEvidence('theme-bf2');
      expect(result.injected).to.have.lengthOf(1);
      await injectFn.markInjected(result.eventIds);

      // Re-inject → should find nothing (event now digested).
      const secondResult = await injectFn.injectIncrementalEvidence('theme-bf2');
      expect(secondResult.injected, 'digested events not re-injected').to.have.lengthOf(0);

      // Clean up created items.
      for (const inj of result.injected) {
        await Zotero.Items.erase(inj.zoteroItemId);
      }
    } catch (e) {
      expect(false, `failed: ${e instanceof Error ? e.message : String(e)}`).to.equal(true);
    }
  });

  it('advanceThemeCursor bumps lastResearchAt, scoping subsequent injections', async function () {
    try {
      await ThemeStore.create({ id: 'theme-bf3', name: 'BF Theme 3' });
      const entity = await EntityStore.create({ kind: 'person', name: 'BF Person 3' });
      await ThemeStore.attachEntity('theme-bf3', entity.id, true);

      const before = Date.now();
      await injectFn.advanceThemeCursor('theme-bf3');
      const theme = await ThemeStore.get('theme-bf3');
      expect(theme.lastResearchAt, 'cursor advanced').to.be.at.least(before);

      // An event older than the cursor should NOT be injected (since filter).
      await EventStore.add({
        entityId: entity.id, strategyIdx: 0,
        changeType: 'new_publication', summary: 'old evt',
        detectedAt: before - 10000, // before cursor
      });
      const result = await injectFn.injectIncrementalEvidence('theme-bf3');
      expect(result.injected, 'old event excluded by cursor').to.have.lengthOf(0);
    } catch (e) {
      expect(false, `failed: ${e instanceof Error ? e.message : String(e)}`).to.equal(true);
    }
  });

  it('injectIncrementalEvidence returns empty for a theme with no entities', async function () {
    try {
      await ThemeStore.create({ id: 'theme-empty', name: 'Empty Theme' });
      const result = await injectFn.injectIncrementalEvidence('theme-empty');
      expect(result.injected, 'no entities → no injection').to.have.lengthOf(0);
      expect(result.eventIds).to.have.lengthOf(0);
    } catch (e) {
      expect(false, `failed: ${e instanceof Error ? e.message : String(e)}`).to.equal(true);
    }
  });
});
