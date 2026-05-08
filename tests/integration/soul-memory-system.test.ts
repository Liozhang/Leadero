/**
 * Integration tests for Soul and Memory systems
 * Tests the complete workflow of personality switching and memory management
 */

import { expect } from "chai";
import "../setup"; // Import test setup
import SoulManager from "../../src/core/soul/SoulManager";
import MemoryManager from "../../src/core/memory/MemoryManager";
import ContextBuilder from "../../src/core/agent/ContextBuilder";
import { parseSoulMarkdown, soulFromParsed } from "../../src/core/soul/SoulParser";

describe("Soul and Memory System Integration", () => {
  beforeEach(async () => {
    // Reset managers before each test
    await SoulManager.initialize();
    await MemoryManager.initialize();
  });

  describe("Soul System Tests", () => {
    describe("Soul Loading", () => {
      it("should load all preset souls", () => {
        const presetSouls = SoulManager.listPresetSouls();
        expect(presetSouls).to.have.lengthOf(3);

        const soulIds = presetSouls.map(s => s.id).sort();
        expect(soulIds).to.deep.equal(['academic', 'creative', 'default']);
      });

      it("should have default soul as fallback", () => {
        const defaultSoul = SoulManager.getSoul('default');
        expect(defaultSoul).to.exist;
        expect(defaultSoul?.name).to.equal('Leadero Assistant');
        expect(defaultSoul?.personality).to.include('Helpful');
      });

      it("should load academic soul with proper constraints", () => {
        const academicSoul = SoulManager.getSoul('academic');
        expect(academicSoul).to.exist;
        expect(academicSoul?.name).to.equal('Academic Researcher');
        expect(academicSoul?.constraints).to.include('Never fabricate');
        expect(academicSoul?.values).to.include('Accuracy');
      });

      it("should load creative soul with proper personality", () => {
        const creativeSoul = SoulManager.getSoul('creative');
        expect(creativeSoul).to.exist;
        expect(creativeSoul?.name).to.equal('Creative Thinker');
        expect(creativeSoul?.personality).to.include('Imaginative');
      });
    });

    describe("Soul Switching", () => {
      it("should switch between souls successfully", () => {
        const initialSoulId = SoulManager.getActiveSoulId();
        expect(initialSoulId).to.equal('default');

        const switched = SoulManager.switchSoul('academic');
        expect(switched).to.be.true;
        expect(SoulManager.getActiveSoulId()).to.equal('academic');
        expect(SoulManager.getActiveSoul().name).to.equal('Academic Researcher');
      });

      it("should fail to switch to non-existent soul", () => {
        const switched = SoulManager.switchSoul('nonexistent');
        expect(switched).to.be.false;
        expect(SoulManager.getActiveSoulId()).to.equal('default');
      });

      it("should maintain preferences across switches", () => {
        SoulManager.switchSoul('creative');
        const creativeSoul = SoulManager.getActiveSoul();
        const creativePrompt = SoulManager.buildSystemPrompt();

        SoulManager.switchSoul('academic');
        const academicSoul = SoulManager.getActiveSoul();
        const academicPrompt = SoulManager.buildSystemPrompt();

        expect(creativePrompt).to.not.equal(academicPrompt);
        expect(creativePrompt).to.include('Imaginative');
        expect(academicPrompt).to.include('Rigorous');
      });
    });

    describe("Soul Parsing", () => {
      it("should parse soul markdown correctly", () => {
        const markdown = `---
id: test-soul
name: Test Soul
personality: Testing personality
values: Test values
constraints: Test constraints
---

Body content with examples`;

        const parsed = parseSoulMarkdown(markdown);
        expect(parsed.frontmatter.id).to.equal('test-soul');
        expect(parsed.frontmatter.name).to.equal('Test Soul');
        expect(parsed.frontmatter.personality).to.equal('Testing personality');
        expect(parsed.body).to.equal('Body content with examples');
      });

      it("should convert parsed soul to config", () => {
        const parsed = {
          frontmatter: {
            id: 'test',
            name: 'Test',
            personality: 'Helpful',
            values: 'Be good',
            constraints: 'No bad'
          },
          body: 'Guidelines'
        };

        const config = soulFromParsed(parsed, true);
        expect(config.id).to.equal('test');
        expect(config.isPreset).to.be.true;
        expect(config.examples).to.equal('Guidelines');
      });

      it("should handle quoted values in frontmatter", () => {
        const markdown = `---
id: "quoted-id"
name: "Quoted Name"
personality: "Multi-word personality"
---

Body`;

        const parsed = parseSoulMarkdown(markdown);
        expect(parsed.frontmatter.id).to.equal('quoted-id');
        expect(parsed.frontmatter.name).to.equal('Quoted Name');
      });

      it("should throw error for invalid markdown", () => {
        expect(() => parseSoulMarkdown('No frontmatter')).to.throw();
      });
    });

    describe("System Prompt Construction", () => {
      it("should build comprehensive system prompt", () => {
        const prompt = SoulManager.buildSystemPrompt('academic');

        expect(prompt).to.include('Academic Researcher');
        expect(prompt).to.include('Rigorous, methodical');
        expect(prompt).to.include('Values:');
        expect(prompt).to.include('Constraints:');
        expect(prompt).to.include('Behavior Guidelines');
        expect(prompt).to.include('Zotero library');
        expect(prompt).to.include('Current date:');
      });

      it("should customize prompt for each soul", () => {
        const defaultPrompt = SoulManager.buildSystemPrompt('default');
        const academicPrompt = SoulManager.buildSystemPrompt('academic');
        const creativePrompt = SoulManager.buildSystemPrompt('creative');

        expect(defaultPrompt).to.include('Leadero Assistant');
        expect(academicPrompt).to.include('Academic Researcher');
        expect(creativePrompt).to.include('Creative Thinker');

        expect(academicPrompt).to.include('Never fabricate');
        expect(creativePrompt).to.include('innovation');
      });
    });
  });

  describe("Memory System Tests", () => {
    describe("Facts Storage", () => {
      it("should store facts for a soul", async () => {
        const fact = await MemoryManager.addFact(
          'default',
          'user_language',
          'English'
        );

        expect(fact.id).to.exist;
        expect(fact.soulId).to.equal('default');
        expect(fact.key).to.equal('user_language');
        expect(fact.content).to.equal('English');
        expect(fact.tier).to.equal('facts');
      });

      it("should retrieve facts for a soul", async () => {
        await MemoryManager.addFact('default', 'style', 'casual');
        await MemoryManager.addFact('default', 'topic', 'technology');

        const facts = await MemoryManager.getFacts('default');
        expect(facts).to.have.lengthOf(2);

        const factKeys = facts.map(f => f.key).sort();
        expect(factKeys).to.deep.equal(['style', 'topic']);
      });

      it("should update existing facts", async () => {
        const fact = await MemoryManager.addFact('default', 'status', 'testing');
        await MemoryManager.updateFact(fact.id, 'updated');

        const facts = await MemoryManager.getFacts('default');
        const updatedFact = facts.find(f => f.id === fact.id);
        expect(updatedFact?.content).to.equal('updated');
      });

      it("should remove facts", async () => {
        const fact = await MemoryManager.addFact('default', 'temp', 'value');
        await MemoryManager.removeFact(fact.id);

        const facts = await MemoryManager.getFacts('default');
        expect(facts).to.have.lengthOf(0);
      });
    });

    describe("History Storage", () => {
      it("should store conversation history", async () => {
        const entry1 = await MemoryManager.addHistoryEntry('default', 'user', 'Hello');
        const entry2 = await MemoryManager.addHistoryEntry('default', 'assistant', 'Hi there!');

        expect(entry1.tier).to.equal('history');
        expect(entry1.key).to.equal('user');
        expect(entry2.key).to.equal('assistant');
      });

      it("should retrieve recent history", async () => {
        await MemoryManager.addHistoryEntry('default', 'user', 'Question 1');
        await MemoryManager.addHistoryEntry('default', 'assistant', 'Answer 1');
        await MemoryManager.addHistoryEntry('default', 'user', 'Question 2');

        const history = await MemoryManager.getRecentHistory('default', 2);
        expect(history).to.have.lengthOf(2);
        expect(history[0].content).to.include('Question 2'); // Most recent first
      });

      it("should consolidate history when exceeding limit", async () => {
        // Add more than maxHistoryPerSoul entries
        for (let i = 0; i < 25; i++) {
          await MemoryManager.addHistoryEntry('default', 'user', `Message ${i}`);
        }

        const history = await MemoryManager.getRecentHistory('default', 100);
        // Should be consolidated to maxHistoryPerSoul (20)
        expect(history.length).to.be.at.most(20);
      });
    });

    describe("Per-Soul Memory Isolation", () => {
      it("should isolate facts between souls", async () => {
        await MemoryManager.addFact('default', 'style', 'casual');
        await MemoryManager.addFact('academic', 'style', 'formal');

        const defaultFacts = await MemoryManager.getFacts('default');
        const academicFacts = await MemoryManager.getFacts('academic');

        expect(defaultFacts).to.have.lengthOf(1);
        expect(defaultFacts[0].content).to.equal('casual');
        expect(academicFacts).to.have.lengthOf(1);
        expect(academicFacts[0].content).to.equal('formal');
      });

      it("should isolate history between souls", async () => {
        await MemoryManager.addHistoryEntry('default', 'user', 'Default question');
        await MemoryManager.addHistoryEntry('academic', 'user', 'Academic question');

        const defaultHistory = await MemoryManager.getRecentHistory('default');
        const academicHistory = await MemoryManager.getRecentHistory('academic');

        expect(defaultHistory).to.have.lengthOf(1);
        expect(defaultHistory[0].content).to.include('Default');
        expect(academicHistory).to.have.lengthOf(1);
        expect(academicHistory[0].content).to.include('Academic');
      });
    });

    describe("Memory Statistics", () => {
      it("should calculate memory statistics correctly", async () => {
        await MemoryManager.addFact('default', 'fact1', 'value1');
        await MemoryManager.addFact('default', 'fact2', 'value2');
        await MemoryManager.addHistoryEntry('default', 'user', 'message1');
        await MemoryManager.addHistoryEntry('default', 'assistant', 'response1');
        await MemoryManager.addHistoryEntry('default', 'user', 'message2');

        await MemoryManager.addFact('academic', 'fact1', 'value1');
        await MemoryManager.addHistoryEntry('academic', 'user', 'message1');

        const stats = await MemoryManager.getStats();

        expect(stats.totalFacts).to.equal(3);
        expect(stats.totalHistory).to.equal(4);
        expect(stats.bySoul['default'].facts).to.equal(2);
        expect(stats.bySoul['default'].history).to.equal(3);
        expect(stats.bySoul['academic'].facts).to.equal(1);
        expect(stats.bySoul['academic'].history).to.equal(1);
      });
    });

    describe("Memory Cleanup", () => {
      it("should clear memory for a specific soul", async () => {
        await MemoryManager.addFact('default', 'test', 'value');
        await MemoryManager.addFact('academic', 'test', 'value');

        await MemoryManager.clearSoulMemory('default');

        const defaultFacts = await MemoryManager.getFacts('default');
        const academicFacts = await MemoryManager.getFacts('academic');

        expect(defaultFacts).to.have.lengthOf(0);
        expect(academicFacts).to.have.lengthOf(1);
      });

      it("should clear all memory", async () => {
        await MemoryManager.addFact('default', 'test', 'value');
        await MemoryManager.addFact('academic', 'test', 'value');

        await MemoryManager.clearAllMemory();

        const stats = await MemoryManager.getStats();
        expect(stats.totalFacts).to.equal(0);
        expect(stats.totalHistory).to.equal(0);
      });
    });
  });

  describe("Context Builder Integration", () => {
    it("should build complete system prompt with soul, memory, and skills", async () => {
      await MemoryManager.addFact('default', 'user_preference', 'concise');
      await MemoryManager.addHistoryEntry('default', 'user', 'Previous question');

      const prompt = await ContextBuilder.buildSystemPrompt('default');

      expect(prompt).to.include('Leadero Assistant');
      expect(prompt).to.include('Known Facts About the User');
      expect(prompt).to.include('user_preference');
      expect(prompt).to.include('Recent Conversation');
      expect(prompt).to.include('Available Tools');
    });

    it("should build messages with history", async () => {
      await MemoryManager.addHistoryEntry('default', 'user', 'Hello');
      await MemoryManager.addHistoryEntry('default', 'assistant', 'Hi!');

      const { messages } = await ContextBuilder.buildMessages('default');

      expect(messages).to.have.lengthOf(3); // system + 2 history
      expect(messages[0].role).to.equal('system');
      expect(messages[1].role).to.equal('user');
      expect(messages[2].role).to.equal('assistant');
    });

    it("should use provided conversation history instead of memory", async () => {
      await MemoryManager.addHistoryEntry('default', 'user', 'Memory message');

      const providedHistory = [
        { role: 'user' as const, content: 'Provided message' }
      ];

      const { messages } = await ContextBuilder.buildMessages('default', providedHistory);

      expect(messages).to.have.lengthOf(2); // system + provided
      expect(messages[1].content).to.equal('Provided message');
    });

    it("should customize context for different souls", async () => {
      await MemoryManager.addFact('default', 'style', 'casual');
      await MemoryManager.addFact('academic', 'style', 'formal');

      const defaultPrompt = await ContextBuilder.buildSystemPrompt('default');
      const academicPrompt = await ContextBuilder.buildSystemPrompt('academic');

      expect(defaultPrompt).to.include('casual');
      expect(academicPrompt).to.include('formal');
      expect(defaultPrompt).to.include('Leadero Assistant');
      expect(academicPrompt).to.include('Academic Researcher');
    });
  });

  describe("End-to-End Workflow", () => {
    it("should complete soul switch with memory isolation workflow", async () => {
      // Start with default soul
      SoulManager.switchSoul('default');
      await MemoryManager.addFact('default', 'conversation_style', 'casual');
      await MemoryManager.addHistoryEntry('default', 'user', 'Hey, what do you think?');

      // Switch to academic soul
      SoulManager.switchSoul('academic');
      await MemoryManager.addFact('academic', 'conversation_style', 'formal');
      await MemoryManager.addHistoryEntry('academic', 'user', 'Could you analyze this paper?');

      // Build contexts for both
      const defaultContext = await ContextBuilder.buildSystemPrompt('default');
      const academicContext = await ContextBuilder.buildSystemPrompt('academic');

      // Verify isolation
      expect(defaultContext).to.include('casual');
      expect(defaultContext).to.not.include('formal');
      expect(academicContext).to.include('formal');
      expect(academicContext).to.not.include('casual');

      // Verify soul personalities
      expect(defaultContext).to.include('Leadero Assistant');
      expect(academicContext).to.include('Academic Researcher');
    });

    it("should maintain memory consistency across multiple operations", async () => {
      const soulId = 'creative';

      // Add multiple facts
      await MemoryManager.addFact(soulId, 'interest', 'AI');
      await MemoryManager.addFact(soulId, 'expertise', 'machine learning');
      await MemoryManager.addFact(soulId, 'language', 'Python');

      // Add conversation history
      await MemoryManager.addHistoryEntry(soulId, 'user', 'Tell me about neural networks');
      await MemoryManager.addHistoryEntry(soulId, 'assistant', 'Neural networks are...');

      // Build context
      const context = await ContextBuilder.buildSystemPrompt(soulId);

      expect(context).to.include('interest');
      expect(context).to.include('AI');
      expect(context).to.include('expertise');
      expect(context).to.include('machine learning');
      expect(context).to.include('neural networks');

      // Verify stats
      const stats = await MemoryManager.getStats();
      expect(stats.bySoul[soulId].facts).to.equal(3);
      expect(stats.bySoul[soulId].history).to.equal(2);
    });
  });

  describe("Performance and Reliability", () => {
    it("should handle large numbers of facts efficiently", async () => {
      const startTime = Date.now();

      for (let i = 0; i < 100; i++) {
        await MemoryManager.addFact('default', `fact_${i}`, `value_${i}`);
      }

      const endTime = Date.now();
      const duration = endTime - startTime;

      expect(duration).to.be.lessThan(5000); // Should complete in under 5 seconds

      const facts = await MemoryManager.getFacts('default');
      expect(facts).to.have.lengthOf(100);
    });

    it("should handle rapid soul switches", () => {
      const startTime = Date.now();

      for (let i = 0; i < 50; i++) {
        SoulManager.switchSoul('default');
        SoulManager.switchSoul('academic');
        SoulManager.switchSoul('creative');
      }

      const endTime = Date.now();
      const duration = endTime - startTime;

      expect(duration).to.be.lessThan(1000); // Should complete in under 1 second
    });

    it("should maintain data integrity under concurrent operations", async () => {
      const promises = [];

      // Simulate concurrent operations
      for (let i = 0; i < 20; i++) {
        promises.push(MemoryManager.addFact('default', `concurrent_${i}`, `value_${i}`));
        promises.push(MemoryManager.addHistoryEntry('default', 'user', `Message ${i}`));
      }

      await Promise.all(promises);

      const stats = await MemoryManager.getStats();
      expect(stats.bySoul['default'].facts).to.equal(20);
      expect(stats.bySoul['default'].history).to.equal(20);
    });
  });
});
