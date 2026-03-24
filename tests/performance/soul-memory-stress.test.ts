/**
 * Performance and Stress Tests for Soul and Memory Systems
 * Tests system behavior under high load and edge cases
 */

import { expect } from "chai";
import "../setup"; // Import test setup
import SoulManager from "../../src/core/soul/SoulManager";
import MemoryManager from "../../src/core/memory/MemoryManager";

describe("Soul and Memory System Performance Tests", () => {
  beforeEach(async () => {
    await SoulManager.initialize();
    await MemoryManager.initialize();
  });

  describe("Memory System Performance", () => {
    it("should handle 1000 fact operations efficiently", async function() {
      this.timeout(10000); // 10 second timeout

      const startTime = Date.now();
      const operations = [];

      // Add 1000 facts
      for (let i = 0; i < 1000; i++) {
        operations.push(
          MemoryManager.addFact('default', `perf_test_${i}`, `value_${i}`)
        );
      }

      await Promise.all(operations);
      const addDuration = Date.now() - startTime;

      // Query all facts
      const queryStart = Date.now();
      const facts = await MemoryManager.getFacts('default');
      const queryDuration = Date.now() - queryStart;

      expect(facts).to.have.lengthOf(1000);
      expect(addDuration).to.be.lessThan(5000); // Should complete in under 5 seconds
      expect(queryDuration).to.be.lessThan(1000); // Query should be under 1 second

      console.log(`Added 1000 facts in ${addDuration}ms`);
      console.log(`Queried 1000 facts in ${queryDuration}ms`);
    });

    it("should handle rapid soul switches", function() {
      this.timeout(5000);

      const iterations = 100;
      const startTime = Date.now();

      for (let i = 0; i < iterations; i++) {
        SoulManager.switchSoul('default');
        SoulManager.switchSoul('academic');
        SoulManager.switchSoul('creative');
      }

      const duration = Date.now() - startTime;
      const switchesPerSecond = (iterations * 3) / (duration / 1000);

      expect(duration).to.be.lessThan(1000); // Should complete in under 1 second
      expect(switchesPerSecond).to.be.greaterThan(100); // At least 100 switches per second

      console.log(`Performed ${iterations * 3} soul switches in ${duration}ms`);
      console.log(`Speed: ${switchesPerSecond.toFixed(2)} switches/second`);
    });

    it("should handle concurrent memory operations", async function() {
      this.timeout(15000);

      const concurrentOperations = 50;
      const startTime = Date.now();

      const operations = [];
      for (let i = 0; i < concurrentOperations; i++) {
        // Mix of facts and history
        operations.push(MemoryManager.addFact('default', `concurrent_fact_${i}`, `value_${i}`));
        operations.push(MemoryManager.addHistoryEntry('default', 'user', `Concurrent message ${i}`));
        operations.push(MemoryManager.addHistoryEntry('default', 'assistant', `Concurrent response ${i}`));
      }

      await Promise.all(operations);
      const duration = Date.now() - startTime;

      const stats = await MemoryManager.getStats();
      expect(stats.bySoul['default'].facts).to.equal(concurrentOperations);
      expect(stats.bySoul['default'].history).to.equal(concurrentOperations * 2);

      console.log(`Completed ${concurrentOperations * 3} concurrent operations in ${duration}ms`);
      console.log(`Throughput: ${((concurrentOperations * 3) / (duration / 1000)).toFixed(2)} ops/second`);
    });
  });

  describe("Memory Consolidation Performance", () => {
    it("should consolidate large history efficiently", async function() {
      this.timeout(10000);

      // Add more than the limit
      const entryCount = 100;
      for (let i = 0; i < entryCount; i++) {
        await MemoryManager.addHistoryEntry('default', 'user', `Message ${i}`);
        await MemoryManager.addHistoryEntry('default', 'assistant', `Response ${i}`);
      }

      const startTime = Date.now();
      await MemoryManager.addHistoryEntry('default', 'user', 'Trigger consolidation');
      const duration = Date.now() - startTime;

      const history = await MemoryManager.getRecentHistory('default', 1000);
      expect(history.length).to.be.at.most(20); // Should be consolidated to max

      console.log(`Consolidated ${entryCount * 2 + 1} entries to ${history.length} in ${duration}ms`);
    });
  });

  describe("Cross-Soul Isolation Stress Test", () => {
    it("should maintain isolation with multiple souls and heavy operations", async function() {
      this.timeout(15000);

      const souls = ['default', 'academic', 'creative'];
      const operationsPerSoul = 50;

      const operations = [];
      for (const soulId of souls) {
        for (let i = 0; i < operationsPerSoul; i++) {
          operations.push(
            MemoryManager.addFact(soulId, `test_${i}`, `${soulId}_value_${i}`)
          );
          operations.push(
            MemoryManager.addHistoryEntry(soulId, 'user', `${soulId} message ${i}`)
          );
        }
      }

      await Promise.all(operations);

      // Verify isolation
      for (const soulId of souls) {
        const facts = await MemoryManager.getFacts(soulId);
        const history = await MemoryManager.getRecentHistory(soulId, 1000);

        expect(facts).to.have.lengthOf(operationsPerSoul);
        expect(history).to.have.lengthOf(operationsPerSoul);

        // Verify content belongs to correct soul
        const factContent = facts[0].content;
        expect(factContent).to.include(soulId);
      }

      console.log(`Successfully isolated ${souls.length} souls with ${operationsPerSoul} operations each`);
    });
  });

  describe("Memory Efficiency", () => {
    it("should handle large content in facts and history", async function() {
      this.timeout(5000);

      const largeContent = 'x'.repeat(10000); // 10KB of data
      const entryCount = 20;

      const startTime = Date.now();
      for (let i = 0; i < entryCount; i++) {
        await MemoryManager.addFact('default', `large_${i}`, largeContent);
        await MemoryManager.addHistoryEntry('default', 'user', largeContent);
      }
      const duration = Date.now() - startTime;

      const facts = await MemoryManager.getFacts('default');
      const history = await MemoryManager.getRecentHistory('default', 1000);

      expect(facts).to.have.lengthOf(entryCount);
      expect(history).to.have.lengthOf(entryCount);
      expect(facts[0].content).to.have.lengthOf(10000);

      console.log(`Stored and retrieved ${entryCount * 2} large entries (total ~${(entryCount * 2 * 10)}KB) in ${duration}ms`);
    });
  });

  describe("Edge Cases and Error Handling", () => {
    it("should handle special characters in content", async function() {
      const specialContent = "Test with 'quotes' and \"double quotes\" and `backticks`\nNewlines\tTabs\nEmoji: 😊🎉";

      const fact = await MemoryManager.addFact('default', 'special', specialContent);
      const facts = await MemoryManager.getFacts('default');

      expect(facts[0].content).to.equal(specialContent);
      console.log('Special characters handled correctly');
    });

    it("should handle very long keys", async function() {
      const longKey = 'a'.repeat(1000);

      const fact = await MemoryManager.addFact('default', longKey, 'test');
      const facts = await MemoryManager.getFacts('default');

      expect(facts[0].key).to.equal(longKey);
      console.log(`Long key (${longKey.length} chars) handled correctly`);
    });

    it("should handle empty content gracefully", async function() {
      const fact = await MemoryManager.addFact('default', 'empty', '');
      const facts = await MemoryManager.getFacts('default');

      expect(facts[0].content).to.equal('');
      console.log('Empty content handled correctly');
    });

    it("should handle rapid switches with memory operations", async function() {
      this.timeout(10000);

      const iterations = 20;
      const results = [];

      for (let i = 0; i < iterations; i++) {
        SoulManager.switchSoul('default');
        await MemoryManager.addFact('default', `iter_${i}`, `default_value_${i}`);

        SoulManager.switchSoul('academic');
        await MemoryManager.addFact('academic', `iter_${i}`, `academic_value_${i}`);

        SoulManager.switchSoul('creative');
        await MemoryManager.addFact('creative', `iter_${i}`, `creative_value_${i}`);

        results.push({
          iteration: i,
          soul: SoulManager.getActiveSoulId()
        });
      }

      // Verify all switches were successful
      expect(results.every(r => r.soul === 'creative')).to.be.true;

      // Verify all facts were stored correctly
      const defaultFacts = await MemoryManager.getFacts('default');
      const academicFacts = await MemoryManager.getFacts('academic');
      const creativeFacts = await MemoryManager.getFacts('creative');

      expect(defaultFacts).to.have.lengthOf(iterations);
      expect(academicFacts).to.have.lengthOf(iterations);
      expect(creativeFacts).to.have.lengthOf(iterations);

      // Verify isolation
      expect(defaultFacts[0].content).to.include('default');
      expect(academicFacts[0].content).to.include('academic');
      expect(creativeFacts[0].content).to.include('creative');

      console.log(`Completed ${iterations} rapid soul switch cycles with memory operations`);
    });
  });

  describe("System Resource Usage", () => {
    it("should maintain stable performance over extended use", async function() {
      this.timeout(20000);

      const rounds = 5;
      const operationsPerRound = 50;
      const durations = [];

      for (let round = 0; round < rounds; round++) {
        const startTime = Date.now();

        for (let i = 0; i < operationsPerRound; i++) {
          await MemoryManager.addFact('default', `round${round}_fact${i}`, `value_${i}`);
          await MemoryManager.addHistoryEntry('default', 'user', `Round ${round} message ${i}`);
        }

        const duration = Date.now() - startTime;
        durations.push(duration);

        // Clean up for next round
        await MemoryManager.clearSoulMemory('default');
      }

      // Check if performance degrades significantly
      const avgDuration = durations.reduce((a, b) => a + b) / durations.length;
      const maxDuration = Math.max(...durations);
      const degradation = maxDuration / avgDuration;

      expect(degradation).to.be.lessThan(2); // Performance should not degrade more than 2x

      console.log(`Performance over ${rounds} rounds:`);
      console.log(`  Average: ${avgDuration.toFixed(2)}ms per round`);
      console.log(`  Max: ${maxDuration.toFixed(2)}ms`);
      console.log(`  Degradation: ${degradation.toFixed(2)}x`);
    });
  });
});

describe("Soul Parser Edge Cases", () => {
  describe("parseSoulMarkdown", () => {
    it("should handle empty values", () => {
      const content = `---
id: test
name: Test
personality: Helpful
values: ""
constraints: ""
---

Body`;
      const parsed = parseSoulMarkdown(content);
      expect(parsed.frontmatter.values).to.equal("");
      expect(parsed.frontmatter.constraints).to.equal("");
    });

    it("should handle multiline values", () => {
      const content = `---
id: test
name: Test
personality: Helpful
values: "Line 1
Line 2
Line 3"
---

Body`;
      const parsed = parseSoulMarkdown(content);
      expect(parsed.frontmatter.values).to.include("Line 1");
    });

    it("should handle special characters in personality", () => {
      const content = `---
id: test
name: Test
personality: "Helpful, friendly, & enthusiastic!"
values: Be good
---

Body`;
      const parsed = parseSoulMarkdown(content);
      expect(parsed.frontmatter.personality).to.include("enthusiastic!");
    });
  });
});
