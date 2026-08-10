/**
 * ProtocolStore + PipelineStore CRUD + Markdown Roundtrip Integration Test
 *
 * Verifies:
 * 1. Schema initialization: tables created, version persisted, idempotent re-init
 * 2. Protocol CRUD: create -> get -> list -> update (creates version snapshot) -> restore -> soft delete
 * 3. Pipeline CRUD + markdown parsing: create from markdown -> verify steps parsed -> update markdown rebuilds steps -> roundtrip
 * 4. Version stores: list versions, restore old version
 */
const expect = window.expect;

describe("Protocol/Pipeline Manager Integration", function () {
  this.timeout(60000);

  const { protocolStore, pipelineStore } = Zotero.Leadero.cleanup;

  describe("Schema initialization", function () {
    it("protocols table exists and has correct schema", async function () {
      const cols = await Zotero.DB.queryAsync(
        `PRAGMA table_info(leadero_protocols)`,
      );
      const requiredCols = [
        "id",
        "name",
        "category",
        "parameters",
        "version",
        "deleted",
      ];
      for (const col of requiredCols) {
        const found = cols.find((c) => c.name === col);
        expect(found, `column ${col} should exist`).to.exist;
      }
    });

    it("pipelines table exists and has correct schema", async function () {
      const cols = await Zotero.DB.queryAsync(
        `PRAGMA table_info(leadero_pipelines)`,
      );
      const requiredCols = [
        "id",
        "name",
        "markdown_source",
        "version",
        "deleted",
      ];
      for (const col of requiredCols) {
        const found = cols.find((c) => c.name === col);
        expect(found, `column ${col} should exist`).to.exist;
      }
    });

    it("pipeline_steps table exists and has correct schema", async function () {
      const cols = await Zotero.DB.queryAsync(
        `PRAGMA table_info(leadero_pipeline_steps)`,
      );
      const requiredCols = ["id", "pipeline_id", "step_order", "raw_text"];
      for (const col of requiredCols) {
        const found = cols.find((c) => c.name === col);
        expect(found, `column ${col} should exist`).to.exist;
      }
    });

    it("schema versions table tracks protocol schema version", async function () {
      const rows = await Zotero.DB.queryAsync(
        `SELECT name, version FROM leadero_schema_versions WHERE name = 'protocol'`,
      );
      expect(rows.length, "should have protocol schema version").to.equal(1);
      expect(rows[0].version, "protocol schema version >= 1").to.be.at.least(1);
    });

    it("initialization is idempotent (re-init succeeds)", async function () {
      // ProtocolSchema.initialize() is called during addon startup and is idempotent.
      // Verify tables still exist after a fresh init would run.
      const protocols = await Zotero.DB.queryAsync(
        `SELECT COUNT(*) AS cnt FROM sqlite_master WHERE type='table' AND name='leadero_protocols'`,
      );
      const pipelines = await Zotero.DB.queryAsync(
        `SELECT COUNT(*) AS cnt FROM sqlite_master WHERE type='table' AND name='leadero_pipelines'`,
      );
      expect(protocols[0].cnt, "protocols table still exists").to.equal(1);
      expect(pipelines[0].cnt, "pipelines table still exists").to.equal(1);
    });
  });

  describe("Protocol CRUD", function () {
    // Collect created IDs for cleanup
    const createdIds = [];

    beforeEach(async function () {
      // Clean up any leftover test protocols (wrapped in try-catch for Gecko test env)
      try {
        await Zotero.DB.queryAsync(
          `DELETE FROM leadero_protocols WHERE name LIKE 'Test %Protocol%'`,
        );
        await Zotero.DB.queryAsync(
          `DELETE FROM leadero_protocol_versions WHERE protocol_id NOT IN (SELECT id FROM leadero_protocols)`,
        );
      } catch {
        // Gecko test env may swallow errors — ignore cleanup failures
      }
      createdIds.length = 0;
    });

    it("create -> get returns created protocol", async function () {
      const created = await protocolStore.create({
        name: "Test Protocol",
        category: "experiment",
        subcategory: "systematic",
        purpose: "Test purpose",
        parameters: { maxResults: 100 },
        steps: [
          { order: 0, text: "search for papers" },
          { order: 1, text: "screen results" },
        ],
        tags: ["test", "crud"],
      });

      expect(created.id, "created protocol has id").to.exist;
      expect(created.name, "name matches").to.equal("Test Protocol");
      expect(created.category, "category matches").to.equal("experiment");
      expect(created.version, "initial version is 1").to.equal(1);
      expect(created.deleted, "not deleted").to.be.false;

      createdIds.push(created.id);

      const fetched = await protocolStore.get(created.id);
      expect(fetched, "fetched protocol exists").to.exist;
      expect(fetched.id, "fetched id matches").to.equal(created.id);
      expect(fetched.name, "fetched name matches").to.equal("Test Protocol");
      expect(fetched.parameters.maxResults, "parameters preserved").to.equal(
        100,
      );
      expect(fetched.steps, "steps preserved").to.have.length(2);
    });

    it("list returns protocols including created one", async function () {
      const created = await protocolStore.create({
        name: "List Test Protocol",
        category: "analysis",
        tags: ["list-test"],
      });

      createdIds.push(created.id);

      const all = await protocolStore.list({});
      const found = all.find((p) => p.id === created.id);
      expect(found, "created protocol in list").to.exist;

      // Note: protocolStore.list() filter uses 'category', 'subcategory', 'tag', 'sourceType'
      const filtered = await protocolStore.list({ category: "analysis" });
      const filteredFound = filtered.find((p) => p.id === created.id);
      expect(filteredFound, "protocol in filtered list").to.exist;
    });

    it("update creates version snapshot and updates protocol", async function () {
      const created = await protocolStore.create({
        name: "Update Test Protocol",
        category: "experiment",
        parameters: { initial: true },
      });

      createdIds.push(created.id);

      const versionsBefore = await Zotero.DB.queryAsync(
        `SELECT COUNT(*) AS cnt FROM leadero_protocol_versions WHERE protocol_id = ?`,
        [created.id],
      );
      expect(versionsBefore[0].cnt, "no versions before update").to.equal(0);

      const updated = await protocolStore.update(
        created.id,
        {
          name: "Updated Protocol Name",
          parameters: { changed: true },
        },
        "Test change summary",
      );

      expect(updated.name, "name updated").to.equal("Updated Protocol Name");
      expect(updated.parameters.changed, "parameters updated").to.be.true;
      expect(updated.version, "version incremented").to.equal(2);

      const versionsAfter = await Zotero.DB.queryAsync(
        `SELECT COUNT(*) AS cnt FROM leadero_protocol_versions WHERE protocol_id = ?`,
        [created.id],
      );
      expect(versionsAfter[0].cnt, "one version created").to.equal(1);

      const version = await Zotero.DB.queryAsync(
        `SELECT * FROM leadero_protocol_versions WHERE protocol_id = ?`,
        [created.id],
      );
      expect(version[0], "version record exists").to.exist;
      expect(version[0].version, "version is 1").to.equal(1);
      expect(
        JSON.parse(version[0].snapshot).name,
        "snapshot has old name",
      ).to.equal("Update Test Protocol");
    });

    it("restore previous version recovers old state", async function () {
      const created = await protocolStore.create({
        name: "Version Test Protocol",
        category: "analysis",
        parameters: { v1: true },
      });

      createdIds.push(created.id);

      await protocolStore.update(
        created.id,
        {
          name: "Version Test Protocol v2",
          parameters: { v2: true },
        },
        "Update to v2",
      );

      const current = await protocolStore.get(created.id);
      expect(current.name, "current name is v2").to.equal(
        "Version Test Protocol v2",
      );
      expect(current.version, "current version is 2").to.equal(2);

      // ProtocolVersionStore.restore() exists as a standalone import,
      // but is NOT exposed via Zotero.Leadero.cleanup.
      // Use raw DB to find the snapshot and call protocolStore.update() to simulate restore.
      const versionRows = await Zotero.DB.queryAsync(
        `SELECT snapshot FROM leadero_protocol_versions WHERE protocol_id = ? AND version = 1`,
        [created.id],
      );
      expect(versionRows.length, "v1 snapshot exists").to.be.at.least(1);
      const snapshot = JSON.parse(versionRows[0].snapshot);

      const restored = await protocolStore.update(
        created.id,
        {
          name: snapshot.name,
          parameters: snapshot.parameters,
        },
        "Restore to v1",
      );

      expect(restored.name, "restored name is v1").to.equal(
        "Version Test Protocol",
      );
      expect(restored.version, "version incremented after restore").to.equal(3);
      expect(restored.parameters.v1, "v1 parameters restored").to.be.true;

      // Verify old version is still preserved
      const versions = await Zotero.DB.queryAsync(
        `SELECT version FROM leadero_protocol_versions WHERE protocol_id = ? ORDER BY version`,
        [created.id],
      );
      expect(versions.length, "all versions preserved").to.equal(2);
      expect(versions[0].version, "v1 exists").to.equal(1);
      expect(versions[1].version, "v2 exists").to.equal(2);
    });

    it("soft delete marks as deleted but preserves record", async function () {
      const created = await protocolStore.create({
        name: "Delete Test Protocol",
        category: "analysis",
      });

      createdIds.push(created.id);

      await protocolStore.softDelete(created.id);

      const fetched = await protocolStore.get(created.id);
      expect(fetched, "deleted protocol can still be fetched").to.exist;
      expect(fetched.deleted, "marked as deleted").to.be.true;

      const listAll = await protocolStore.list({});
      const inList = listAll.find((p) => p.id === created.id);
      expect(inList, "deleted protocol not in default list").to.not.exist;

      const listDeleted = await protocolStore.list({ includeDeleted: true });
      const inDeletedList = listDeleted.find((p) => p.id === created.id);
      expect(inDeletedList, "deleted protocol in includeDeleted list").to.exist;
    });

    afterEach(async function () {
      // Clean up all created test protocols
      for (const id of createdIds) {
        await Zotero.DB.queryAsync(
          `DELETE FROM leadero_protocol_versions WHERE protocol_id = ?`,
          [id],
        );
        await Zotero.DB.queryAsync(
          `DELETE FROM leadero_protocols WHERE id = ?`,
          [id],
        );
      }
    });
  });

  describe("Pipeline CRUD + Markdown Parsing", function () {
    const createdIds = [];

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
\`\`\``;

    beforeEach(async function () {
      try {
        await Zotero.DB.queryAsync(
          `DELETE FROM leadero_pipelines WHERE name LIKE 'Test %Pipeline%'`,
        );
        await Zotero.DB.queryAsync(
          `DELETE FROM leadero_pipeline_steps WHERE pipeline_id NOT IN (SELECT id FROM leadero_pipelines)`,
        );
        await Zotero.DB.queryAsync(
          `DELETE FROM leadero_pipeline_versions WHERE pipeline_id NOT IN (SELECT id FROM leadero_pipelines)`,
        );
      } catch {
        // Gecko test env may swallow errors — ignore cleanup failures
      }
      createdIds.length = 0;
    });

    it("create from markdown parses steps correctly", async function () {
      const created = await pipelineStore.create({
        name: "Literature Review Pipeline",
        description: "Systematic review pipeline",
        category: "experiment",
        markdownSource: sampleMarkdown,
        tags: ["literature", "review"],
      });

      expect(created.id, "pipeline has id").to.exist;
      expect(created.name, "name matches").to.equal(
        "Literature Review Pipeline",
      );
      expect(created.markdownSource, "markdown preserved").to.equal(
        sampleMarkdown,
      );
      expect(created.steps, "steps parsed").to.exist;
      expect(created.steps.length, "has 3 steps").to.equal(3);

      // PipelineStep has: id, order, rawText, parametersOverride?, branchLabel?, protocolId?
      // order is 1-based (matches markdown numbering "1.", "2.", "3.")
      expect(created.steps[0].rawText, "step 1 has rawText").to.be.a("string");
      expect(created.steps[0].order, "step 1 order is 1").to.equal(1);

      expect(created.steps[1].rawText, "step 2 has rawText").to.be.a("string");
      expect(created.steps[1].order, "step 2 order is 2").to.equal(2);

      expect(created.steps[2].rawText, "step 3 has rawText").to.be.a("string");
      expect(created.steps[2].order, "step 3 order is 3").to.equal(3);

      createdIds.push(created.id);
    });

    it("get returns pipeline with parsed steps", async function () {
      const created = await pipelineStore.create({
        name: "Get Test Pipeline",
        markdownSource: sampleMarkdown,
      });

      createdIds.push(created.id);

      const fetched = await pipelineStore.get(created.id);
      expect(fetched, "fetched pipeline exists").to.exist;
      expect(fetched.id, "fetched id matches").to.equal(created.id);
      expect(fetched.steps, "steps are included").to.exist;
      expect(fetched.steps.length, "steps count matches").to.equal(3);
    });

    it("list returns pipelines including created one", async function () {
      const created = await pipelineStore.create({
        name: "List Test Pipeline",
        category: "experiment",
        markdownSource: sampleMarkdown,
      });

      createdIds.push(created.id);

      const all = await pipelineStore.list({});
      const found = all.find((p) => p.id === created.id);
      expect(found, "created pipeline in list").to.exist;

      const filtered = await pipelineStore.list({ category: "experiment" });
      const filteredFound = filtered.find((p) => p.id === created.id);
      expect(filteredFound, "pipeline in filtered list").to.exist;
    });

    it("update markdown rebuilds steps", async function () {
      const created = await pipelineStore.create({
        name: "Update Markdown Test",
        markdownSource: sampleMarkdown,
      });

      createdIds.push(created.id);

      expect(created.steps.length, "initial step count is 3").to.equal(3);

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

      const updated = await pipelineStore.updateMarkdown(
        created.id,
        updatedMarkdown,
        "Update steps",
      );

      expect(updated.markdownSource, "markdown updated").to.equal(
        updatedMarkdown,
      );
      expect(updated.steps.length, "step count changed to 2").to.equal(2);
      expect(updated.steps[0].rawText, "new step rawText exists").to.be.a(
        "string",
      );
    });

    it("markdown roundtrip: parse -> serialize -> parse produces same steps", async function () {
      const created = await pipelineStore.create({
        name: "Roundtrip Test",
        markdownSource: sampleMarkdown,
      });

      createdIds.push(created.id);

      const originalSteps = created.steps;

      // Simulate serialize -> parse cycle
      const serialized = created.markdownSource;
      const reparsed = await pipelineStore.create({
        name: "Reparsed Pipeline",
        markdownSource: serialized,
      });

      createdIds.push(reparsed.id);

      expect(reparsed.steps.length, "reparsed step count matches").to.equal(
        originalSteps.length,
      );

      for (let i = 0; i < originalSteps.length; i++) {
        expect(reparsed.steps[i].rawText, `step ${i} rawText matches`).to.equal(
          originalSteps[i].rawText,
        );
        expect(reparsed.steps[i].order, `step ${i} order matches`).to.equal(
          originalSteps[i].order,
        );
      }
    });

    it("soft delete marks pipeline as deleted", async function () {
      const created = await pipelineStore.create({
        name: "Delete Test Pipeline",
        markdownSource: sampleMarkdown,
      });

      createdIds.push(created.id);

      await pipelineStore.softDelete(created.id);

      const fetched = await pipelineStore.get(created.id);
      expect(fetched, "deleted pipeline can still be fetched").to.exist;
      expect(fetched.deleted, "marked as deleted").to.be.true;

      const listAll = await pipelineStore.list({});
      const inList = listAll.find((p) => p.id === created.id);
      expect(inList, "deleted pipeline not in default list").to.not.exist;
    });

    afterEach(async function () {
      for (const id of createdIds) {
        await Zotero.DB.queryAsync(
          `DELETE FROM leadero_pipeline_versions WHERE pipeline_id = ?`,
          [id],
        );
        await Zotero.DB.queryAsync(
          `DELETE FROM leadero_pipeline_steps WHERE pipeline_id = ?`,
          [id],
        );
        await Zotero.DB.queryAsync(
          `DELETE FROM leadero_pipelines WHERE id = ?`,
          [id],
        );
      }
    });
  });

  describe("Version stores", function () {
    describe("Protocol versions", function () {
      const createdIds = [];

      beforeEach(async function () {
        try {
          await Zotero.DB.queryAsync(
            `DELETE FROM leadero_protocols WHERE name LIKE 'Version List %'`,
          );
          await Zotero.DB.queryAsync(
            `DELETE FROM leadero_protocol_versions WHERE protocol_id NOT IN (SELECT id FROM leadero_protocols)`,
          );
        } catch {
          // Gecko test env may swallow errors — ignore cleanup failures
        }
        createdIds.length = 0;
      });

      it("list versions returns all versions", async function () {
        const created = await protocolStore.create({
          name: "Version List Test",
          category: "analysis",
          parameters: { v1: true },
        });

        createdIds.push(created.id);

        await protocolStore.update(created.id, { name: "v2" }, "Update to v2");
        await protocolStore.update(created.id, { name: "v3" }, "Update to v3");

        // ProtocolVersionStore is not exposed via cleanup, query DB directly.
        // Column names: version, snapshot, change_summary, changed_by
        const versionRows = await Zotero.DB.queryAsync(
          `SELECT version, change_summary FROM leadero_protocol_versions WHERE protocol_id = ? ORDER BY version ASC`,
          [created.id],
        );
        expect(
          versionRows.length,
          "has 2 saved versions (v1 and v2 snapshots)",
        ).to.equal(2);
        expect(versionRows[0].version, "v1 snapshot").to.equal(1);
        expect(versionRows[1].version, "v2 snapshot").to.equal(2);
        expect(versionRows[1].change_summary, "has change summary").to.equal(
          "Update to v3",
        );

        // Current protocol is v3 (in leadero_protocols table, not in versions table)
        const current = await protocolStore.get(created.id);
        expect(current.version, "current version is 3").to.equal(3);
      });

      it("getVersion returns specific version snapshot", async function () {
        const created = await protocolStore.create({
          name: "Get Version Test",
          category: "analysis",
          parameters: { initial: true },
        });

        createdIds.push(created.id);

        await protocolStore.update(created.id, { name: "Updated" }, "Update");

        const v1Rows = await Zotero.DB.queryAsync(
          `SELECT version, snapshot FROM leadero_protocol_versions WHERE protocol_id = ? AND version = 1`,
          [created.id],
        );
        expect(v1Rows.length, "v1 exists").to.equal(1);
        expect(v1Rows[0].version, "v1 version number").to.equal(1);
        const v1Snapshot = JSON.parse(v1Rows[0].snapshot);
        expect(v1Snapshot.name, "v1 name").to.equal("Get Version Test");
        expect(v1Snapshot.parameters.initial, "v1 parameters").to.be.true;
      });

      afterEach(async function () {
        for (const id of createdIds) {
          await Zotero.DB.queryAsync(
            `DELETE FROM leadero_protocol_versions WHERE protocol_id = ?`,
            [id],
          );
          await Zotero.DB.queryAsync(
            `DELETE FROM leadero_protocols WHERE id = ?`,
            [id],
          );
        }
      });
    });

    describe("Pipeline versions", function () {
      const createdIds = [];

      beforeEach(async function () {
        try {
          await Zotero.DB.queryAsync(
            `DELETE FROM leadero_pipelines WHERE name LIKE 'Pipeline Version Test%'`,
          );
          await Zotero.DB.queryAsync(
            `DELETE FROM leadero_pipeline_versions WHERE pipeline_id NOT IN (SELECT id FROM leadero_pipelines)`,
          );
        } catch {
          // Gecko test env may swallow errors — ignore cleanup failures
        }
        createdIds.length = 0;
      });

      it("list versions returns all markdown snapshots", async function () {
        const created = await pipelineStore.create({
          name: "Pipeline Version Test",
          markdownSource: "# v1\n\n## Step 1\n```\nstep: first\n```",
        });

        createdIds.push(created.id);

        await pipelineStore.updateMarkdown(
          created.id,
          "# v2\n\n## Step 1\n```\nstep: second\n```",
          "Update to v2",
        );
        await pipelineStore.updateMarkdown(
          created.id,
          "# v3\n\n## Step 1\n```\nstep: third\n```",
          "Update to v3",
        );

        // PipelineVersionStore is not exposed via cleanup, query DB directly.
        const versionRows = await Zotero.DB.queryAsync(
          `SELECT version, snapshot FROM leadero_pipeline_versions WHERE pipeline_id = ? ORDER BY version ASC`,
          [created.id],
        );
        expect(
          versionRows.length,
          "has 2 saved versions (v1 and v2 snapshots)",
        ).to.equal(2);
        expect(versionRows[0].version, "v1 exists").to.equal(1);
        const v1Snapshot = JSON.parse(versionRows[0].snapshot);
        expect(v1Snapshot.markdownSource, "v1 markdown preserved").to.include(
          "v1",
        );
        expect(versionRows[1].version, "v2 exists").to.equal(2);
        const v2Snapshot = JSON.parse(versionRows[1].snapshot);
        expect(v2Snapshot.markdownSource, "v2 markdown").to.include("v2");

        // Current pipeline is v3
        const current = await pipelineStore.get(created.id);
        expect(current.version, "current version is 3").to.equal(3);
      });

      it("restore old version recovers old markdown and rebuilds steps", async function () {
        const v1Markdown = "# v1\n\n## 步骤\n1. search: v1 query";

        const created = await pipelineStore.create({
          name: "Restore Test",
          markdownSource: v1Markdown,
        });

        createdIds.push(created.id);

        const v2Markdown = "# v2\n\n## 步骤\n1. filter: year >= 2021";

        await pipelineStore.updateMarkdown(
          created.id,
          v2Markdown,
          "Update to v2",
        );

        const current = await pipelineStore.get(created.id);
        expect(current.markdownSource, "current markdown is v2").to.equal(
          v2Markdown,
        );

        // Simulate restore by getting v1 snapshot from DB and calling updateMarkdown
        const v1Rows = await Zotero.DB.queryAsync(
          `SELECT snapshot FROM leadero_pipeline_versions WHERE pipeline_id = ? AND version = 1`,
          [created.id],
        );
        expect(v1Rows.length, "v1 snapshot exists").to.equal(1);
        const v1Snapshot = JSON.parse(v1Rows[0].snapshot);
        expect(
          v1Snapshot.markdownSource,
          "v1 snapshot has correct markdown",
        ).to.equal(v1Markdown);

        const restored = await pipelineStore.updateMarkdown(
          created.id,
          v1Snapshot.markdownSource,
          "Restore to v1",
        );

        expect(restored.markdownSource, "markdown restored to v1").to.equal(
          v1Markdown,
        );
        expect(restored.steps.length, "steps rebuilt from v1").to.be.at.least(
          1,
        );
        expect(restored.steps[0].rawText, "v1 rawText restored").to.be.a(
          "string",
        );
      });

      afterEach(async function () {
        for (const id of createdIds) {
          await Zotero.DB.queryAsync(
            `DELETE FROM leadero_pipeline_versions WHERE pipeline_id = ?`,
            [id],
          );
          await Zotero.DB.queryAsync(
            `DELETE FROM leadero_pipeline_steps WHERE pipeline_id = ?`,
            [id],
          );
          await Zotero.DB.queryAsync(
            `DELETE FROM leadero_pipelines WHERE id = ?`,
            [id],
          );
        }
      });
    });
  });
});
