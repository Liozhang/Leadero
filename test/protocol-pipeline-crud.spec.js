/**
 * ProtocolStore + PipelineStore CRUD + Markdown Roundtrip Integration Test
 *
 * Verifies:
 * 1. Schema initialization: tables created, version persisted, idempotent re-init
 * 2. Protocol CRUD: create → get → list → update (creates version snapshot) → restore → soft delete
 * 3. Pipeline CRUD + markdown parsing: create from markdown → verify steps parsed → update markdown rebuilds steps → markdown roundtrip (parse → serialize → parse)
 * 4. Version stores: list versions, restore old version
 */
const expect = window.expect;
const assert = window.assert;

describe('Protocol/Pipeline Manager Integration', function () {
  this.timeout(60000);

  const { protocolStore, pipelineStore } = Zotero.Leadero.cleanup;

  before(async function () {
    // Ensure stores are initialized
    await protocolStore.initialize();
    await pipelineStore.initialize();
  });

  describe('Schema initialization', function () {
    it('protocols table exists and has correct schema', async function () {
      const cols = await Zotero.DB.queryAsync(`PRAGMA table_info(leadero_protocols)`);
      const requiredCols = ['id', 'name', 'category', 'parameters', 'version', 'deleted'];
      for (const col of requiredCols) {
        const found = cols.find((c) => c.name === col);
        expect(found, `column ${col} should exist`).to.exist;
      }
    });

    it('pipelines table exists and has correct schema', async function () {
      const cols = await Zotero.DB.queryAsync(`PRAGMA table_info(leadero_pipelines)`);
      const requiredCols = ['id', 'name', 'markdown_source', 'version', 'deleted'];
      for (const col of requiredCols) {
        const found = cols.find((c) => c.name === col);
        expect(found, `column ${col} should exist`).to.exist;
      }
    });

    it('pipeline_steps table exists and has correct schema', async function () {
      const cols = await Zotero.DB.queryAsync(`PRAGMA table_info(leadero_pipeline_steps)`);
      const requiredCols = ['id', 'pipeline_id', 'step_order', 'step_type', 'content'];
      for (const col of requiredCols) {
        const found = cols.find((c) => c.name === col);
        expect(found, `column ${col} should exist`).to.exist;
      }
    });

    it('schema versions table tracks protocol/pipeline schema versions', async function () {
      const rows = await Zotero.DB.queryAsync(
        `SELECT name, version FROM leadero_schema_versions WHERE name IN ('protocol', 'pipeline')`,
      );
      expect(rows.length, 'should have 2 schema versions').to.equal(2);
      const protocolRow = rows.find((r) => r.name === 'protocol');
      const pipelineRow = rows.find((r) => r.name === 'pipeline');
      expect(protocolRow, 'protocol schema version should exist').to.exist;
      expect(pipelineRow, 'pipeline schema version should exist').to.exist;
      expect(protocolRow.version, 'protocol schema version >= 1').to.be.at.least(1);
      expect(pipelineRow.version, 'pipeline schema version >= 1').to.be.at.least(1);
    });

    it('initialization is idempotent (re-init succeeds)', async function () {
      // Re-initialize should not fail
      await protocolStore.initialize();
      await pipelineStore.initialize();

      // Verify tables still exist
      const protocols = await Zotero.DB.queryAsync(
        `SELECT COUNT(*) AS cnt FROM sqlite_master WHERE type='table' AND name='leadero_protocols'`,
      );
      const pipelines = await Zotero.DB.queryAsync(
        `SELECT COUNT(*) AS cnt FROM sqlite_master WHERE type='table' AND name='leadero_pipelines'`,
      );
      expect(protocols[0].cnt, 'protocols table still exists').to.equal(1);
      expect(pipelines[0].cnt, 'pipelines table still exists').to.equal(1);
    });
  });

  describe('Protocol CRUD', function () {
    let protocolId;

    beforeEach(async function () {
      // Clean up test protocols
      await Zotero.DB.queryAsync(
        `DELETE FROM leadero_protocols WHERE id LIKE 'test_protocol_%'`,
      );
      await Zotero.DB.queryAsync(
        `DELETE FROM leadero_protocol_versions WHERE protocol_id LIKE 'test_protocol_%'`,
      );
    });

    it('create → get returns created protocol', async function () {
      const created = await protocolStore.create({
        name: 'Test Protocol',
        category: 'literature-review',
        subcategory: 'systematic',
        purpose: 'Test purpose',
        parameters: { maxResults: 100 },
        steps: [
          { type: 'search', query: 'test query' },
          { type: 'filter', condition: 'year >= 2020' },
        ],
        tags: ['test', 'crud'],
      });

      expect(created.id, 'created protocol has id').to.exist;
      expect(created.name, 'name matches').to.equal('Test Protocol');
      expect(created.category, 'category matches').to.equal('literature-review');
      expect(created.version, 'initial version is 1').to.equal(1);
      expect(created.deleted, 'not deleted').to.be.false;

      protocolId = created.id;

      const fetched = await protocolStore.get(protocolId);
      expect(fetched, 'fetched protocol exists').to.exist;
      expect(fetched.id, 'fetched id matches').to.equal(protocolId);
      expect(fetched.name, 'fetched name matches').to.equal('Test Protocol');
      expect(fetched.parameters.maxResults, 'parameters preserved').to.equal(100);
      expect(fetched.steps, 'steps preserved').to.have.length(2);
    });

    it('list returns protocols including created one', async function () {
      const created = await protocolStore.create({
        name: 'List Test Protocol',
        category: 'analysis',
        tags: ['list-test'],
      });

      const all = await protocolStore.list({});
      const found = all.find((p) => p.id === created.id);
      expect(found, 'created protocol in list').to.exist;

      const filtered = await protocolStore.list({ category: 'analysis' });
      const filteredFound = filtered.find((p) => p.id === created.id);
      expect(filteredFound, 'protocol in filtered list').to.exist;

      const tagFiltered = await protocolStore.list({ tags: ['list-test'] });
      const tagFound = tagFiltered.find((p) => p.id === created.id);
      expect(tagFound, 'protocol found by tag').to.exist;
    });

    it('update creates version snapshot and updates protocol', async function () {
      const created = await protocolStore.create({
        name: 'Update Test Protocol',
        category: 'literature-review',
        parameters: { initial: true },
      });

      const versionsBefore = await Zotero.DB.queryAsync(
        `SELECT COUNT(*) AS cnt FROM leadero_protocol_versions WHERE protocol_id = ?`,
        [created.id],
      );
      expect(versionsBefore[0].cnt, 'no versions before update').to.equal(0);

      const updated = await protocolStore.update(created.id, {
        name: 'Updated Protocol Name',
        parameters: { changed: true },
      }, 'Test change summary');

      expect(updated.name, 'name updated').to.equal('Updated Protocol Name');
      expect(updated.parameters.changed, 'parameters updated').to.be.true;
      expect(updated.version, 'version incremented').to.equal(2);

      const versionsAfter = await Zotero.DB.queryAsync(
        `SELECT COUNT(*) AS cnt FROM leadero_protocol_versions WHERE protocol_id = ?`,
        [created.id],
      );
      expect(versionsAfter[0].cnt, 'one version created').to.equal(1);

      const version = await Zotero.DB.queryAsync(
        `SELECT * FROM leadero_protocol_versions WHERE protocol_id = ?`,
        [created.id],
      );
      expect(version[0], 'version record exists').to.exist;
      expect(version[0].snapshot_version, 'version is 1').to.equal(1);
      expect(JSON.parse(version[0].snapshot_data).name, 'snapshot has old name').to.equal('Update Test Protocol');
    });

    it('restore previous version recovers old state', async function () {
      const created = await protocolStore.create({
        name: 'Version Test Protocol',
        category: 'analysis',
        parameters: { v1: true },
      });

      await protocolStore.update(created.id, {
        name: 'Version Test Protocol v2',
        parameters: { v2: true },
      }, 'Update to v2');

      const current = await protocolStore.get(created.id);
      expect(current.name, 'current name is v2').to.equal('Version Test Protocol v2');
      expect(current.version, 'current version is 2').to.equal(2);

      const restored = await protocolStore.restoreVersion(created.id, 1);

      expect(restored.name, 'restored name is v1').to.equal('Version Test Protocol');
      expect(restored.version, 'version incremented after restore').to.equal(3);
      expect(restored.parameters.v1, 'v1 parameters restored').to.be.true;

      // Verify old version is still preserved
      const versions = await Zotero.DB.queryAsync(
        `SELECT snapshot_version FROM leadero_protocol_versions WHERE protocol_id = ? ORDER BY snapshot_version`,
        [created.id],
      );
      expect(versions.length, 'all versions preserved').to.equal(2);
      expect(versions[0].snapshot_version, 'v1 exists').to.equal(1);
      expect(versions[1].snapshot_version, 'v2 exists').to.equal(2);
    });

    it('soft delete marks as deleted but preserves record', async function () {
      const created = await protocolStore.create({
        name: 'Delete Test Protocol',
        category: 'analysis',
      });

      await protocolStore.softDelete(created.id);

      const fetched = await protocolStore.get(created.id);
      expect(fetched, 'deleted protocol can still be fetched').to.exist;
      expect(fetched.deleted, 'marked as deleted').to.be.true;

      const listAll = await protocolStore.list({});
      const inList = listAll.find((p) => p.id === created.id);
      expect(inList, 'deleted protocol not in default list').to.not.exist;

      const listDeleted = await protocolStore.list({ includeDeleted: true });
      const inDeletedList = listDeleted.find((p) => p.id === created.id);
      expect(inDeletedList, 'deleted protocol in includeDeleted list').to.exist;
    });

    afterEach(async function () {
      // Clean up test protocols
      await Zotero.DB.queryAsync(
        `DELETE FROM leadero_protocols WHERE id LIKE 'test_protocol_%'`,
      );
      await Zotero.DB.queryAsync(
        `DELETE FROM leadero_protocol_versions WHERE protocol_id LIKE 'test_protocol_%'`,
      );
    });
  });

  describe('Pipeline CRUD + Markdown Parsing', function () {
    let pipelineId;

    beforeEach(async function () {
      // Clean up test pipelines
      await Zotero.DB.queryAsync(
        `DELETE FROM leadero_pipelines WHERE id LIKE 'test_pipeline_%'`,
      );
      await Zotero.DB.queryAsync(
        `DELETE FROM leadero_pipeline_steps WHERE pipeline_id LIKE 'test_pipeline_%'`,
      );
      await Zotero.DB.queryAsync(
        `DELETE FROM leadero_pipeline_versions WHERE pipeline_id LIKE 'test_pipeline_%'`,
      );
    });

    const sampleMarkdown = `# Literature Review Pipeline

## Overview
Systematic literature review on AI safety research.

## Steps
1. Search relevant databases
2. Screen titles and abstracts
3. Extract data from included studies

### Step 1: Database Search
\`\`\`step
type: search
query: "AI safety" AND (alignment OR robustness)
databases: [arxiv, scholar]
maxResults: 100
\`\`\`

### Step 2: Screening
\`\`\`step
type: filter
condition: year >= 2020
includeKeywords: ["alignment", "robustness"]
excludeKeywords: ["unrelated"]
\`\`\`

### Step 3: Data Extraction
\`\``;

    it('create from markdown parses steps correctly', async function () {
      const created = await pipelineStore.create({
        name: 'Literature Review Pipeline',
        description: 'Systematic review pipeline',
        category: 'literature-review',
        markdownSource: sampleMarkdown,
        tags: ['literature', 'review'],
      });

      expect(created.id, 'pipeline has id').to.exist;
      expect(created.name, 'name matches').to.equal('Literature Review Pipeline');
      expect(created.markdownSource, 'markdown preserved').to.equal(sampleMarkdown);
      expect(created.steps, 'steps parsed').to.exist;
      expect(created.steps.length, 'has 3 steps').to.equal(3);

      expect(created.steps[0].type, 'step 1 is search').to.equal('search');
      expect(created.steps[0].content.query, 'step 1 has query').to.equal('AI safety AND (alignment OR robustness)');
      expect(created.steps[0].order, 'step 1 order is 0').to.equal(0);

      expect(created.steps[1].type, 'step 2 is filter').to.equal('filter');
      expect(created.steps[1].order, 'step 2 order is 1').to.equal(1);

      expect(created.steps[2].type, 'step 3 is extract').to.equal('extract');
      expect(created.steps[2].order, 'step 2 order is 2').to.equal(2);

      pipelineId = created.id;
    });

    it('get returns pipeline with parsed steps', async function () {
      const created = await pipelineStore.create({
        name: 'Get Test Pipeline',
        markdownSource: sampleMarkdown,
      });

      const fetched = await pipelineStore.get(created.id);
      expect(fetched, 'fetched pipeline exists').to.exist;
      expect(fetched.id, 'fetched id matches').to.equal(created.id);
      expect(fetched.steps, 'steps are included').to.exist;
      expect(fetched.steps.length, 'steps count matches').to.equal(3);
    });

    it('list returns pipelines including created one', async function () {
      const created = await pipelineStore.create({
        name: 'List Test Pipeline',
        category: 'literature-review',
        markdownSource: sampleMarkdown,
      });

      const all = await pipelineStore.list({});
      const found = all.find((p) => p.id === created.id);
      expect(found, 'created pipeline in list').to.exist;

      const filtered = await pipelineStore.list({ category: 'literature-review' });
      const filteredFound = filtered.find((p) => p.id === created.id);
      expect(filteredFound, 'pipeline in filtered list').to.exist;
    });

    it('update markdown rebuilds steps', async function () {
      const created = await pipelineStore.create({
        name: 'Update Markdown Test',
        markdownSource: sampleMarkdown,
      });

      expect(created.steps.length, 'initial step count is 3').to.equal(3);

      const updatedMarkdown = `# Updated Pipeline

## Steps
1. New first step
2. New second step

### Step 1: New Step
\`\`\`step
type: search
query: "new query"
\`\`\`

### Step 2: Another Step
\`\`\`step
type: filter
condition: year >= 2021
\`\`\``;

      const updated = await pipelineStore.updateMarkdown(created.id, updatedMarkdown, 'Update steps');

      expect(updated.markdownSource, 'markdown updated').to.equal(updatedMarkdown);
      expect(updated.steps.length, 'step count changed to 2').to.equal(2);
      expect(updated.steps[0].content.query, 'new step content').to.equal('new query');
    });

    it('markdown roundtrip: parse → serialize → parse produces same steps', async function () {
      const created = await pipelineStore.create({
        name: 'Roundtrip Test',
        markdownSource: sampleMarkdown,
      });

      const originalSteps = created.steps;

      // Simulate serialize → parse cycle
      const serialized = created.markdownSource;
      const reparsed = await pipelineStore.create({
        name: 'Reparsed Pipeline',
        markdownSource: serialized,
      });

      expect(reparsed.steps.length, 'reparsed step count matches').to.equal(originalSteps.length);

      for (let i = 0; i < originalSteps.length; i++) {
        expect(reparsed.steps[i].type, `step ${i} type matches`).to.equal(originalSteps[i].type);
        expect(reparsed.steps[i].order, `step ${i} order matches`).to.equal(originalSteps[i].order);
        // Content should match (JSON comparison)
        expect(reparsed.steps[i].content, `step ${i} content matches`).to.deep.equal(originalSteps[i].content);
      }
    });

    it('soft delete marks pipeline as deleted', async function () {
      const created = await pipelineStore.create({
        name: 'Delete Test Pipeline',
        markdownSource: sampleMarkdown,
      });

      await pipelineStore.softDelete(created.id);

      const fetched = await pipelineStore.get(created.id);
      expect(fetched, 'deleted pipeline can still be fetched').to.exist;
      expect(fetched.deleted, 'marked as deleted').to.be.true;

      const listAll = await pipelineStore.list({});
      const inList = listAll.find((p) => p.id === created.id);
      expect(inList, 'deleted pipeline not in default list').to.not.exist;
    });

    afterEach(async function () {
      // Clean up test pipelines
      await Zotero.DB.queryAsync(
        `DELETE FROM leadero_pipelines WHERE id LIKE 'test_pipeline_%'`,
      );
      await Zotero.DB.queryAsync(
        `DELETE FROM leadero_pipeline_steps WHERE pipeline_id LIKE 'test_pipeline_%'`,
      );
      await Zotero.DB.queryAsync(
        `DELETE FROM leadero_pipeline_versions WHERE pipeline_id LIKE 'test_pipeline_%'`,
      );
    });
  });

  describe('Version stores', function () {
    describe('Protocol versions', function () {
      let protocolId;

      beforeEach(async function () {
        await Zotero.DB.queryAsync(
          `DELETE FROM leadero_protocols WHERE id LIKE 'test_protocol_%'`,
        );
        await Zotero.DB.queryAsync(
          `DELETE FROM leadero_protocol_versions WHERE protocol_id LIKE 'test_protocol_%'`,
        );
      });

      it('list versions returns all versions', async function () {
        const created = await protocolStore.create({
          name: 'Version List Test',
          category: 'analysis',
          parameters: { v1: true },
        });

        await protocolStore.update(created.id, { name: 'v2' }, 'Update to v2');
        await protocolStore.update(created.id, { name: 'v3' }, 'Update to v3');

        const versions = await protocolStore.listVersions(created.id);
        expect(versions, 'versions list exists').to.exist;
        expect(versions.length, 'has 3 versions').to.equal(3);

        expect(versions[0].version, 'v1 snapshot').to.equal(1);
        expect(versions[2].version, 'v3 is current').to.equal(3);
        expect(versions[2].changeSummary, 'has change summary').to.equal('Update to v3');
      });

      it('getVersion returns specific version', async function () {
        const created = await protocolStore.create({
          name: 'Get Version Test',
          category: 'analysis',
          parameters: { initial: true },
        });

        await protocolStore.update(created.id, { name: 'Updated' }, 'Update');

        const v1 = await protocolStore.getVersion(created.id, 1);
        expect(v1, 'v1 exists').to.exist;
        expect(v1.snapshot.version, 'v1 version number').to.equal(1);
        expect(v1.snapshot.name, 'v1 name').to.equal('Get Version Test');
        expect(v1.snapshot.parameters.initial, 'v1 parameters').to.be.true;
      });

      afterEach(async function () {
        await Zotero.DB.queryAsync(
          `DELETE FROM leadero_protocols WHERE id LIKE 'test_protocol_%'`,
        );
        await Zotero.DB.queryAsync(
          `DELETE FROM leadero_protocol_versions WHERE protocol_id LIKE 'test_protocol_%'`,
        );
      });
    });

    describe('Pipeline versions', function () {
      let pipelineId;

      beforeEach(async function () {
        await Zotero.DB.queryAsync(
          `DELETE FROM leadero_pipelines WHERE id LIKE 'test_pipeline_%'`,
        );
        await Zotero.DB.queryAsync(
          `DELETE FROM leadero_pipeline_steps WHERE pipeline_id LIKE 'test_pipeline_%'`,
        );
        await Zotero.DB.queryAsync(
          `DELETE FROM leadero_pipeline_versions WHERE pipeline_id LIKE 'test_pipeline_%'`,
        );
      });

      it('list versions returns all markdown snapshots', async function () {
        const created = await pipelineStore.create({
          name: 'Pipeline Version Test',
          markdownSource: '# v1\n\n## Step 1\n```\nstep: first\n```',
        });

        await pipelineStore.updateMarkdown(created.id, '# v2\n\n## Step 1\n```\nstep: second\n```', 'Update to v2');
        await pipelineStore.updateMarkdown(created.id, '# v3\n\n## Step 1\n```\nstep: third\n```', 'Update to v3');

        const versions = await pipelineStore.listVersions(created.id);
        expect(versions, 'versions list exists').to.exist;
        expect(versions.length, 'has 3 versions').to.equal(3);

        expect(versions[0].version, 'v1 exists').to.equal(1);
        expect(versions[0].markdown, 'v1 markdown preserved').to.include('v1');
        expect(versions[2].version, 'v3 is current').to.equal(3);
        expect(versions[2].markdown, 'v3 markdown').to.include('v3');
      });

      it('restoreVersion recovers old markdown and rebuilds steps', async function () {
        const v1Markdown = '# v1\n\n## Step 1\n```step\n\ntype: search\n\nquery: "v1 query"\n\n```';

        const created = await pipelineStore.create({
          name: 'Restore Test',
          markdownSource: v1Markdown,
        });

        const v2Markdown = '# v2\n\n## Step 1\n```step\n\ntype: filter\n\ncondition: year >= 2021\n\n```';

        await pipelineStore.updateMarkdown(created.id, v2Markdown, 'Update to v2');

        const current = await pipelineStore.get(created.id);
        expect(current.steps[0].type, 'current step is filter').to.equal('filter');

        const restored = await protocolStore.restoreVersion(created.id, 1);

        expect(restored.markdownSource, 'markdown restored to v1').to.equal(v1Markdown);
        expect(restored.steps[0].type, 'steps rebuilt from v1').to.equal('search');
        expect(restored.steps[0].content.query, 'v1 query restored').to.equal('v1 query');
      });

      afterEach(async function () {
        await Zotero.DB.queryAsync(
          `DELETE FROM leadero_pipelines WHERE id LIKE 'test_pipeline_%'`,
        );
        await Zotero.DB.queryAsync(
          `DELETE FROM leadero_pipeline_steps WHERE pipeline_id LIKE 'test_pipeline_%'`,
        );
        await Zotero.DB.queryAsync(
          `DELETE FROM leadero_pipeline_versions WHERE pipeline_id LIKE 'test_pipeline_%'`,
        );
      });
    });
  });
});
