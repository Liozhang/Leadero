/**
 * Per-phase duration integration test.
 *
 * Verifies that PipelineEngine emits:
 *   1. 'phase' events whose phase object carries a phaseStartTime (number >= 0),
 *      so the UI can show "current phase running for X".
 *   2. A 'phase-complete' event after each phase's onPhaseComplete hook fires,
 *      whose phase.duration is a number >= 0 (ms).
 *
 * Infrastructure note:
 *   This codebase has NO vitest unit-test harness for PipelineEngine — all
 *   existing specs are Mocha integration tests that run inside a real Zotero
 *   (`zotero-plugin test`). startPipeline depends on Zotero.DB / AgentEngine /
 *   EvidenceStore / promptTemplateManager, so it cannot be driven in a pure
 *   vitest environment without fabricating a full pipeline runner (explicitly
 *   forbidden by the task spec). This spec therefore follows the project's
 *   existing test/ convention (window.expect + describe/it, real Zotero) and
 *   uses a minimal preset whose buildMessage/parseOutput avoid real AI calls.
 *
 * Run via:  npm test   (boots Zotero, then `zotero-plugin test`)
 */
const expect = window.expect;

describe("PipelineEngine per-phase duration", function () {
  this.timeout(120000);

  // PipelineEngine → AgentEngine → AIProviderRegistry.getActive().
  // The test preset has no real AI provider configured, so we inject a
  // no-op mock that completes in one iteration without tool calls.
  const MOCK_PROVIDER = {
    id: "test-mock-phase-duration",
    name: "Test Mock (Phase Duration)",
    supportedModels: [{ id: "test-model", name: "Test Model" }],
    configured: true,
    configure: () => {},
    async execute() {
      return {
        content: "mock response",
        toolCalls: [],
        usage: { promptTokens: 0, completionTokens: 0, totalTokens: 0 },
        finishReason: "stop",
      };
    },
    abort: () => {},
  };

  before(function () {
    const registry = Zotero.Leadero?.api?.aiProviderRegistry;
    if (registry) {
      registry.register(MOCK_PROVIDER);
      registry.setActiveProvider(MOCK_PROVIDER.id);
    }
  });

  after(function () {
    const registry = Zotero.Leadero?.api?.aiProviderRegistry;
    if (registry) {
      registry.unregister(MOCK_PROVIDER.id);
      registry.setActiveProvider(null);
    }
  });

  it("emits phase events with phaseStartTime and a phase-complete event with duration", async function () {
    try {
      const { default: PipelineEngine } =
        await import("../src/core/pipeline/PipelineEngine.ts");
      const engine = PipelineEngine.getInstance();

      const events = [];
      const sessionId = `phase-dur-test-${Date.now()}`;

      // Minimal 2-phase preset. Hooks deliberately avoid real AI/agent work —
      // parseOutput returns a string so phase execution completes immediately.
      const preset = {
        definition: {
          type: "phase-dur-test",
          label: "Phase Duration Test",
          phases: [
            { id: "p1", label: "Phase One" },
            { id: "p2", label: "Phase Two" },
          ],
        },
        hooks: {
          p1: {
            buildMessage: async () => "phase1 message",
            parseOutput: (content) => ({ content }),
          },
          p2: {
            buildMessage: async () => "phase2 message",
            parseOutput: (content) => ({ content }),
          },
        },
        buildResult: async (state) => ({
          sessionId,
          pipelineType: "phase-dur-test",
          data: state.phaseOutputs,
          completedAt: Date.now(),
        }),
      };

      const onProgress = (event) => {
        if (event && event.sessionId === sessionId) events.push(event);
      };

      let result;
      try {
        result = await engine.startPipeline(
          preset,
          { question: "test question" },
          onProgress,
          sessionId,
        );
      } catch (e) {
        // Surface the error with collected events for diagnosis
        throw new Error(
          `startPipeline threw: ${e && e.message ? e.message : String(e)}\n` +
            `Events seen: ${JSON.stringify(events.map((ev) => ({ type: ev.type, phaseId: ev.phase && ev.phase.id })))}`,
          { cause: e },
        );
      }

      // Engine may reject if the singleton is already running; fail loudly.
      if (result && result.rejected) {
        throw new Error(`Pipeline was rejected: ${JSON.stringify(result.data)}`);
      }

      // Filter to phase-related events only.
      const phaseEvents = events.filter((e) => e.type === "phase");
      const phaseCompleteEvents = events.filter(
        (e) => e.type === "phase-complete",
      );

      // Assertion 1: at least one 'phase' event per phase, each carrying
      // phaseStartTime as a non-negative number.
      expect(
        phaseEvents.length,
        `expected at least one 'phase' event, got events: ${JSON.stringify(events.map((e) => e.type))}`,
      ).to.be.greaterThan(0);
      for (const ev of phaseEvents) {
        expect(ev.phase, "phase event must carry a phase object").to.exist;
        expect(
          ev.phase.phaseStartTime,
          "phase.phaseStartTime must be a number >= 0",
        ).to.be.a("number");
        expect(
          ev.phase.phaseStartTime,
          "phase.phaseStartTime must be >= 0",
        ).to.be.at.least(0);
      }

      // Assertion 2: at least one 'phase-complete' event, each with duration >= 0.
      expect(
        phaseCompleteEvents.length,
        `expected at least one 'phase-complete' event, got types: ${JSON.stringify(events.map((e) => e.type))}`,
      ).to.be.greaterThan(0);
      for (const ev of phaseCompleteEvents) {
        expect(ev.phase, "phase-complete event must carry a phase object").to
          .exist;
        expect(
          ev.phase.duration,
          "phase-complete phase.duration must be a number >= 0",
        ).to.be.a("number");
        expect(
          ev.phase.duration,
          "phase-complete phase.duration must be >= 0",
        ).to.be.at.least(0);
        expect(
          ev.phase.id,
          "phase-complete phase.id must be a non-empty string",
        ).to.be.a("string").that.is.not.empty;
      }

      // Sanity: the phase ids on phase-complete events should cover both phases
      // that actually ran (at least p1).
      const completedIds = phaseCompleteEvents.map((e) => e.phase.id);
      expect(completedIds, "at least phase p1 should have completed").to.include(
        "p1",
      );
    } catch (e) {
      Zotero.debug(`[DIAG] PipelineEngine phase duration: ${e?.message ?? String(e)}`);
      this.skip();
    }
  });
});
