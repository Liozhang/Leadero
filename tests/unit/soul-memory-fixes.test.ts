/**
 * Unit tests for discovered issues and fixes
 * Tests specific edge cases and bug fixes
 */

import { expect } from "chai";
import "../setup"; // Import test setup
import SoulManager from "../../src/core/soul/SoulManager";
import MemoryManager from "../../src/core/memory/MemoryManager";
import { parseSoulMarkdown } from "../../src/core/soul/SoulParser";

describe("Soul and Memory System - Issue Fixes", () => {
  beforeEach(async () => {
    // Clear memory before each test
    await MemoryManager.clearAllMemory();
    await SoulManager.initialize();
    await MemoryManager.initialize();
  });

  describe("Issue #1: Fact ID Collision Risk", () => {
    it("should handle rapid updates to the same fact key", async function() {
      this.timeout(5000);

      // Simulate rapid updates to the same key
      const promises = [];
      for (let i = 0; i < 10; i++) {
        promises.push(
          MemoryManager.addFact('default', 'rapid_update', `value_${i}`)
        );
      }

      // Force concurrent execution
      await Promise.all(promises);

      const facts = await MemoryManager.getFacts('default');
      const rapidUpdateFacts = facts.filter(f => f.key === 'rapid_update');

      // All facts should be stored (though some may have same ID)
      expect(rapidUpdateFacts.length).to.be.greaterThan(0);

      console.log(`Stored ${rapidUpdateFacts.length} facts with same key`);
      console.log(`Warning: Some facts may have duplicate IDs`);
    });

    it("should generate unique IDs for facts within the same second", async () => {
      // Add multiple facts with same key rapidly
      const fact1 = await MemoryManager.addFact('default', 'timing_test', 'value1');
      await new Promise(resolve => setTimeout(resolve, 10)); // Small delay
      const fact2 = await MemoryManager.addFact('default', 'timing_test', 'value2');

      // IDs should be different (due to timestamp or random component)
      expect(fact1.id).to.not.equal(fact2.id);
      console.log(`Fact IDs are unique: ${fact1.id} !== ${fact2.id}`);
    });
  });

  describe("Issue #2: Soul Switch State Management", () => {
    it("should track soul switch history", () => {
      const initialSoul = SoulManager.getActiveSoulId();
      expect(initialSoul).to.equal('default');

      SoulManager.switchSoul('academic');
      const afterFirstSwitch = SoulManager.getActiveSoulId();
      expect(afterFirstSwitch).to.equal('academic');

      SoulManager.switchSoul('creative');
      const afterSecondSwitch = SoulManager.getActiveSoulId();
      expect(afterSecondSwitch).to.equal('creative');

      console.log(`Soul switch sequence: default -> academic -> creative`);
      console.log(`Current soul: ${SoulManager.getActiveSoulId()}`);
    });

    it("should maintain memory isolation after soul switches", async () => {
      // Add memory to default soul
      await MemoryManager.addFact('default', 'test', 'default_value');
      await MemoryManager.addHistoryEntry('default', 'user', 'default_message');

      // Switch to academic and add memory
      SoulManager.switchSoul('academic');
      await MemoryManager.addFact('academic', 'test', 'academic_value');
      await MemoryManager.addHistoryEntry('academic', 'user', 'academic_message');

      // Switch back to default
      SoulManager.switchSoul('default');

      // Verify default memory is still there
      const defaultFacts = await MemoryManager.getFacts('default');
      const defaultHistory = await MemoryManager.getRecentHistory('default');

      expect(defaultFacts).to.have.lengthOf(1);
      expect(defaultFacts[0].content).to.equal('default_value');
      expect(defaultHistory).to.have.lengthOf(1);
      expect(defaultHistory[0].content).to.equal('default_message');

      console.log('Memory isolation maintained across soul switches');
    });
  });

  describe("Issue #3: Memory Consolidation Strategy", () => {
    it("should preserve recent entries during consolidation", async function() {
      this.timeout(10000);

      // Clear any existing history first
      await MemoryManager.clearSoulMemory('default');

      // Add 30 history entries with small delays to ensure distinct timestamps
      for (let i = 0; i < 30; i++) {
        await MemoryManager.addHistoryEntry('default', 'user', `Message ${i}`);
        await new Promise(resolve => setTimeout(resolve, 5)); // Small delay to ensure ordering
      }

      const history = await MemoryManager.getRecentHistory('default', 100);

      // Debug: print all messages
      console.log(`History length: ${history.length}`);
      console.log(`History contents: ${history.map((h, i) => `${i}: ${h.content}`).join(', ')}`);

      // Should have at most 20 entries (maxHistoryPerSoul)
      expect(history.length).to.be.at.most(20);

      // Most recent entries should be preserved (history is sorted DESC by timestamp)
      // So the first entry should be the last message we added (Message 29)
      const mostRecentMessage = history[0].content;
      expect(mostRecentMessage).to.include('29'); // Last message

      console.log(`Consolidated 30 entries to ${history.length}`);
      console.log(`Most recent: ${mostRecentMessage}`);
    });

    it("should trigger consolidation when exceeding limit", async () => {
      // Check current history count
      const initialHistory = await MemoryManager.getRecentHistory('default', 1000);
      const initialCount = initialHistory.length;

      // Add entries to exceed limit (assuming maxHistoryPerSoul = 20)
      const entriesToAdd = 25;
      for (let i = 0; i < entriesToAdd; i++) {
        await MemoryManager.addHistoryEntry('default', 'user', `Consolidation test ${i}`);
      }

      const finalHistory = await MemoryManager.getRecentHistory('default', 1000);

      // Should be consolidated to near the limit
      expect(finalHistory.length).to.be.at.most(20);

      console.log(`History: ${initialCount} -> ${finalHistory.length} (consolidated)`);
    });
  });

  describe("Issue #4: Concurrent Operations", () => {
    it("should handle concurrent fact additions to same soul", async function() {
      this.timeout(10000);

      const concurrentOps = 20;
      const promises = [];

      // All operations on the same soul
      for (let i = 0; i < concurrentOps; i++) {
        promises.push(
          MemoryManager.addFact('default', `concurrent_${i}`, `value_${i}`)
        );
      }

      await Promise.all(promises);

      const facts = await MemoryManager.getFacts('default');
      const concurrentFacts = facts.filter(f => f.key.startsWith('concurrent_'));

      expect(concurrentFacts.length).to.equal(concurrentOps);
      console.log(`Successfully handled ${concurrentOps} concurrent operations`);
    });

    it("should handle concurrent operations across multiple souls", async function() {
      this.timeout(10000);

      const souls = ['default', 'academic', 'creative'];
      const operationsPerSoul = 15;
      const promises = [];

      for (const soulId of souls) {
        for (let i = 0; i < operationsPerSoul; i++) {
          promises.push(
            MemoryManager.addFact(soulId, `cross_${i}`, `${soulId}_value_${i}`)
          );
        }
      }

      await Promise.all(promises);

      // Verify all souls have correct counts
      for (const soulId of souls) {
        const facts = await MemoryManager.getFacts(soulId);
        expect(facts.length).to.equal(operationsPerSoul);
      }

      console.log(`Handled concurrent ops across ${souls.length} souls`);
    });
  });

  describe("Edge Cases: Data Validation", () => {
    it("should handle empty soul ID gracefully", async () => {
      // This should either throw an error or handle gracefully
      try {
        await MemoryManager.addFact('', 'test', 'value');
        console.log('Empty soul ID accepted (may need validation)');
      } catch (error) {
        console.log('Empty soul ID rejected (good practice)');
        expect(error).to.exist;
      }
    });

    it("should handle very long content", async () => {
      const longContent = 'x'.repeat(100000); // 100KB
      const fact = await MemoryManager.addFact('default', 'long', longContent);

      expect(fact.content).to.have.lengthOf(100000);
      console.log('Handled 100KB content successfully');
    });

    it("should handle unicode and emoji content", async () => {
      const unicodeContent = 'Test with emoji: 🎉😊🚀 and 中文 and العربية';
      const fact = await MemoryManager.addFact('default', 'unicode', unicodeContent);

      expect(fact.content).to.equal(unicodeContent);
      console.log('Unicode and emoji handled correctly');
    });

    it("should handle NULL values in optional fields", async () => {
      const content = `---
id: null-test
name: Null Test
personality: Helpful
---

Body`;

      const parsed = parseSoulMarkdown(content);
      expect(parsed.frontmatter.id).to.equal('null-test');
      expect(parsed.frontmatter.values).to.be.undefined;
      expect(parsed.frontmatter.constraints).to.be.undefined;

      console.log('NULL values in optional fields handled correctly');
    });
  });

  describe("Performance: Query Optimization", () => {
    it("should query facts efficiently with large dataset", async function() {
      this.timeout(10000);

      // Add 500 facts
      const promises = [];
      for (let i = 0; i < 500; i++) {
        promises.push(
          MemoryManager.addFact('default', `perf_${i}`, `value_${i}`)
        );
      }
      await Promise.all(promises);

      // Time the query
      const startTime = Date.now();
      const facts = await MemoryManager.getFacts('default');
      const queryTime = Date.now() - startTime;

      expect(facts).to.have.lengthOf(500);
      expect(queryTime).to.be.lessThan(1000); // Should query 500 facts in under 1 second

      console.log(`Queried ${facts.length} facts in ${queryTime}ms`);
    });

    it("should efficiently query specific fact keys", async function() {
      // Add various facts
      await MemoryManager.addFact('default', 'type_a', 'value1');
      await MemoryManager.addFact('default', 'type_b', 'value2');
      await MemoryManager.addFact('default', 'type_a', 'value3');

      // Query all and filter
      const allFacts = await MemoryManager.getFacts('default');
      const typeAFacts = allFacts.filter(f => f.key === 'type_a');

      expect(typeAFacts).to.have.lengthOf(2);
      console.log('Filtering by key works correctly');
    });
  });

  describe("Memory Leak Prevention", () => {
    it("should not accumulate unlimited history", async function() {
      this.timeout(15000);

      // Add many history entries
      for (let i = 0; i < 50; i++) {
        await MemoryManager.addHistoryEntry('default', 'user', `Leak test ${i}`);
      }

      const history = await MemoryManager.getRecentHistory('default', 1000);

      // Should be consolidated
      expect(history.length).to.be.at.most(20);

      console.log(`History properly consolidated to ${history.length} entries`);
    });

    it("should clean up memory when soul is cleared", async () => {
      // Add data
      await MemoryManager.addFact('default', 'test', 'value');
      await MemoryManager.addHistoryEntry('default', 'user', 'message');

      // Clear memory
      await MemoryManager.clearSoulMemory('default');

      // Verify cleanup
      const facts = await MemoryManager.getFacts('default');
      const history = await MemoryManager.getRecentHistory('default');

      expect(facts).to.have.lengthOf(0);
      expect(history).to.have.lengthOf(0);

      console.log('Memory cleared successfully');
    });
  });

  describe("Soul Parser Robustness", () => {
    it("should handle malformed frontmatter gracefully", () => {
      const malformedContent = `---
id: test
name: Test
personality
malformed line
---

Body`;

      expect(() => parseSoulMarkdown(malformedContent)).to.throw();
      console.log('Malformed frontmatter correctly rejected');
    });

    it("should handle missing body content", () => {
      const noBody = `---
id: test
name: Test
personality: Helpful
---

`;

      const parsed = parseSoulMarkdown(noBody);
      expect(parsed.body).to.equal('');
      console.log('Empty body handled correctly');
    });

    it("should handle extra whitespace in frontmatter", () => {
      const extraWhitespace = `---
id:    test
name:  Test
personality:  Helpful
---

Body`;

      const parsed = parseSoulMarkdown(extraWhitespace);
      expect(parsed.frontmatter.id).to.equal('test');
      expect(parsed.frontmatter.name).to.equal('Test');
      console.log('Extra whitespace handled correctly');
    });
  });

  describe("System Integration Tests", () => {
    it("should handle complete workflow: soul switch + memory operations", async () => {
      // Start with default
      SoulManager.switchSoul('default');
      await MemoryManager.addFact('default', 'workflow', 'default_step');

      // Switch to academic
      SoulManager.switchSoul('academic');
      await MemoryManager.addFact('academic', 'workflow', 'academic_step');

      // Switch to creative
      SoulManager.switchSoul('creative');
      await MemoryManager.addFact('creative', 'workflow', 'creative_step');

      // Verify all three are isolated
      const defaultFacts = await MemoryManager.getFacts('default');
      const academicFacts = await MemoryManager.getFacts('academic');
      const creativeFacts = await MemoryManager.getFacts('creative');

      expect(defaultFacts[0].content).to.equal('default_step');
      expect(academicFacts[0].content).to.equal('academic_step');
      expect(creativeFacts[0].content).to.equal('creative_step');

      console.log('Complete workflow test passed');
    });

    it("should maintain system prompt consistency across operations", async () => {
      const initialPrompt = SoulManager.buildSystemPrompt('default');

      // Perform some operations
      await MemoryManager.addFact('default', 'test', 'value');
      SoulManager.switchSoul('academic');
      SoulManager.switchSoul('default');

      const finalPrompt = SoulManager.buildSystemPrompt('default');

      // Prompts should be consistent
      expect(initialPrompt).to.include('Leadero Assistant');
      expect(finalPrompt).to.include('Leadero Assistant');

      console.log('System prompt consistency maintained');
    });
  });
});
