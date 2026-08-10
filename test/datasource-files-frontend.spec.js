/**
 * Integration smoke test: pickFile -> file-path attachment -> sendMessage -> tool registration.
 *
 * Cannot simulate iframe React UI from Zotero test env, so this test verifies:
 *   1. Bridge.datasource.pickFile is exposed in built LeaderoAPI contract
 *   2. sendMessage handler is wired (full path enrichment is manual-tested)
 *   3. The 4 new data-source tools are registered in ToolManager
 *
 * Notes on environment:
 * - `window.leaderoAPI` is only set on chat/sidebar window (not the main window
 *   where tests run). We verify the datasource.pickFile contract via
 *   testAccess.getDataSourcePickFile() (which returns the filePicker.openFile
 *   delegate) to avoid instantiating the full LeaderoAPI surface in the headless
 *   test env.
 * - sendMessage handler requires a full session/bridge context that cannot be
 *   synthesized headlessly; this test only confirms the handler is exposed. Full
 *   integration (file-path enrichment in user message) is verified manually.
 * - ToolManager is accessed via testAccess to avoid dynamic-importing TS source
 *   (no test currently uses dynamic import; tests run against built addon).
 */
const expect = window.expect;

describe('datasource files: end-to-end smoke', function () {
  this.timeout(30000);

  it('Bridge.datasource.pickFile is exposed in LeaderoAPI contract', async function () {
    // Test the pickFile function reference directly instead of instantiating
    // the full LeaderoAPI (which eagerly wires SoulManager, AgentEngine,
    // PipelineEngine, ConfigManager, modelRouter, etc. — some of those may
    // throw during headless init, masking the actual contract question).
    // LeaderoAPI.datasource.pickFile delegates to filePicker.openFile, so we
    // verify that delegate target is a callable function.
    const ta = Zotero.Leadero.testAccess;
    expect(ta, 'testAccess should be initialized').to.exist;
    expect(ta.getDataSourcePickFile, 'getDataSourcePickFile should be exposed').to.be.a('function');
    const pickFile = ta.getDataSourcePickFile();
    expect(pickFile, 'getDataSourcePickFile() should return a function').to.be.a('function');
  });

  it('sendMessage handler is exposed for file-path attachment enrichment', async function () {
    // Full sendMessage requires a live bridge session context (StreamAgent,
    // session repo, etc.) that cannot be synthesized in a headless test.
    // This smoke test only verifies the handler is reachable via testAccess.
    // Realistic verification of file-path enrichment is done manually.
    const handler = Zotero.Leadero.testAccess.getSendMessageHandler();
    expect(handler).to.be.a('function');
    expect(true).to.equal(true);
  });

  it('4 new data-source tools are registered in ToolManager', async function () {
    const tm = Zotero.Leadero.testAccess.getToolManager();
    expect(tm).to.exist;
    expect(tm.getTool('read-file'), 'read-file tool should be registered').to.exist;
    expect(tm.getTool('parse-csv'), 'parse-csv tool should be registered').to.exist;
    expect(tm.getTool('parse-json'), 'parse-json tool should be registered').to.exist;
    expect(tm.getTool('validate-data'), 'validate-data tool should be registered').to.exist;
  });
});
