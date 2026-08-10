/**
 * TrackingSchema — unified tracking tables initialization.
 *
 * Verifies the four new tables (leadero_entities, leadero_tracking_events,
 * leadero_themes, leadero_theme_entities) are created with the expected
 * columns and that the schema version row is persisted.
 *
 * NOTE: leadero_schema_versions is intentionally NOT cleared in beforeEach —
 * the "records schema version" assertion reads the 'tracking' row written by
 * initialize(). Business tables ARE cleared to prevent leakage from other specs.
 */

describe('Unified Tracking Schema', function () {
  this.timeout(30000);

  // Clear tracking business tables before EACH it (child→parent FK order).
  // Schema-version row is intentionally preserved (see initialize() assertion).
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

  it('initializes 4 unified tracking tables', async function () {
    try {
      const { default: trackingSchema } = await import(
        '../src/core/tracking/schema/TrackingSchema.js'
      );
      await trackingSchema.initialize();

      const tables = await Zotero.DB.queryAsync(
        `SELECT name FROM sqlite_master WHERE type='table' AND name IN (?, ?, ?, ?)`,
        [
          'leadero_entities',
          'leadero_tracking_events',
          'leadero_themes',
          'leadero_theme_entities',
        ],
      );
      const names = (tables ?? []).map((r) => r.name);
      expect(names, `tables found: ${JSON.stringify(names)}`).to.include(
        'leadero_entities',
      );
      expect(names).to.include('leadero_tracking_events');
      expect(names).to.include('leadero_themes');
      expect(names).to.include('leadero_theme_entities');
    } catch (e) {
      expect(
        false,
        `test failed: ${e instanceof Error ? e.message : String(e)}\n${e instanceof Error ? e.stack : ''}`,
      ).to.equal(true);
    }
  });

  it('creates leadero_entities with required columns', async function () {
    try {
      const { default: trackingSchema } = await import(
        '../src/core/tracking/schema/TrackingSchema.js'
      );
      await trackingSchema.initialize();

      const cols = await Zotero.DB.queryAsync(
        `PRAGMA table_info(leadero_entities)`,
      );
      const colNames = new Set((cols ?? []).map((c) => c.name));
      // Core columns — strategies (JSON) is the key multi-source field.
      for (const col of [
        'id', 'kind', 'name', 'aliases', 'description', 'metadata',
        'strategies', 'status', 'last_active_at', 'source',
        'created_at', 'updated_at',
      ]) {
        expect(colNames.has(col), `missing column: ${col}`).to.equal(true);
      }
    } catch (e) {
      expect(
        false,
        `test failed: ${e instanceof Error ? e.message : String(e)}\n${e instanceof Error ? e.stack : ''}`,
      ).to.equal(true);
    }
  });

  it('creates leadero_tracking_events with digested column (backflow anchor)', async function () {
    try {
      const { default: trackingSchema } = await import(
        '../src/core/tracking/schema/TrackingSchema.js'
      );
      await trackingSchema.initialize();

      const cols = await Zotero.DB.queryAsync(
        `PRAGMA table_info(leadero_tracking_events)`,
      );
      const colNames = new Set((cols ?? []).map((c) => c.name));
      for (const col of [
        'id', 'entity_id', 'strategy_idx', 'change_type', 'summary',
        'detail', 'detected_at', 'importance', 'read', 'digested',
      ]) {
        expect(colNames.has(col), `missing column: ${col}`).to.equal(true);
      }
    } catch (e) {
      expect(
        false,
        `test failed: ${e instanceof Error ? e.message : String(e)}\n${e instanceof Error ? e.stack : ''}`,
      ).to.equal(true);
    }
  });

  it('records schema version in leadero_schema_versions', async function () {
    try {
      const { default: trackingSchema } = await import(
        '../src/core/tracking/schema/TrackingSchema.js'
      );
      await trackingSchema.initialize();

      const rows = await Zotero.DB.queryAsync(
        `SELECT version FROM leadero_schema_versions WHERE name = ?`,
        ['tracking'],
      );
      const version = (((rows ?? [])[0]) || {}).version;
      expect(version, `expected tracking schema version, got: ${version}`).to.equal(1);
    } catch (e) {
      expect(
        false,
        `test failed: ${e instanceof Error ? e.message : String(e)}\n${e instanceof Error ? e.stack : ''}`,
      ).to.equal(true);
    }
  });

  it('enforces entity CASCADE delete to events and theme links', async function () {
    try {
      const { default: trackingSchema } = await import(
        '../src/core/tracking/schema/TrackingSchema.js'
      );
      await trackingSchema.initialize();

      // Insert a theme, an entity, link them, and add an event.
      await Zotero.DB.queryAsync(
        `INSERT INTO leadero_themes (id, name) VALUES (?, ?)`,
        ['theme-cascade-test', 'Cascade Test Theme'],
      );
      const entityInsert = await Zotero.DB.queryAsync(
        `INSERT INTO leadero_entities (kind, name) VALUES (?, ?)`,
        ['researcher', 'Cascade Test Entity'],
      );
      const entityId = (((entityInsert || [])[0]) || {}).id ?? (((entityInsert || {}).lastID));
      // Fallback: look up by name if lastID unavailable.
      let id = entityId;
      if (!id) {
        const found = await Zotero.DB.queryAsync(
          `SELECT id FROM leadero_entities WHERE name = ?`,
          ['Cascade Test Entity'],
        );
        id = (((found ?? [])[0]) || {}).id;
      }
      expect(id, 'entity id must be resolved').to.be.ok;

      await Zotero.DB.queryAsync(
        `INSERT INTO leadero_theme_entities (theme_id, entity_id, is_key) VALUES (?, ?, ?)`,
        ['theme-cascade-test', id, 1],
      );
      await Zotero.DB.queryAsync(
        `INSERT INTO leadero_tracking_events (id, entity_id, change_type, summary, detected_at) VALUES (?, ?, ?, ?, ?)`,
        ['evt-cascade-test', id, 'new_publication', 'test event', Date.now()],
      );

      // Delete the entity — events and theme links should cascade.
      await Zotero.DB.queryAsync(`DELETE FROM leadero_entities WHERE id = ?`, [id]);

      const eventCount = await Zotero.DB.queryAsync(
        `SELECT COUNT(*) AS cnt FROM leadero_tracking_events WHERE entity_id = ?`,
        [id],
      );
      const linkCount = await Zotero.DB.queryAsync(
        `SELECT COUNT(*) AS cnt FROM leadero_theme_entities WHERE entity_id = ?`,
        [id],
      );

      expect(
        (((eventCount ?? [])[0]) || {}).cnt,
        'event should be cascade-deleted with entity',
      ).to.equal(0);
      expect(
        (((linkCount ?? [])[0]) || {}).cnt,
        'theme link should be cascade-deleted with entity',
      ).to.equal(0);

      // Cleanup theme
      await Zotero.DB.queryAsync(`DELETE FROM leadero_themes WHERE id = ?`, [
        'theme-cascade-test',
      ]);
    } catch (e) {
      expect(
        false,
        `test failed: ${e instanceof Error ? e.message : String(e)}\n${e instanceof Error ? e.stack : ''}`,
      ).to.equal(true);
    }
  });
});
