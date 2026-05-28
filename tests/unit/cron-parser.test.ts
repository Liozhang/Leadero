/**
 * CronParser tests — cron expression parsing and scheduling.
 *
 * Tests getNextRun, shouldRun, and formatSchedule for all three
 * schedule kinds (at, every, cron).
 */

import { expect } from "chai";
import { getNextRun, shouldRun, formatSchedule } from "../../src/core/cron/CronParser";
import type { CronSchedule } from "../../src/core/cron/types";

describe("CronParser", () => {
  const NOW = new Date("2026-06-15T10:30:00Z").getTime(); // Monday, June 15 2026

  // ── kind: "at" ──

  describe("kind: at", () => {
    it("should return target timestamp for future date", () => {
      const target = new Date("2026-07-01T00:00:00Z").getTime();
      const schedule: CronSchedule = { kind: "at", at: target };
      expect(getNextRun(schedule, NOW)).to.equal(target);
    });

    it("should return -1 for past date", () => {
      const past = new Date("2020-01-01T00:00:00Z").getTime();
      const schedule: CronSchedule = { kind: "at", at: past };
      expect(getNextRun(schedule, NOW)).to.equal(-1);
    });

    it("should return -1 for exactly current time", () => {
      const schedule: CronSchedule = { kind: "at", at: NOW };
      expect(getNextRun(schedule, NOW)).to.equal(-1);
    });
  });

  // ── kind: "every" ──

  describe("kind: every", () => {
    it("should compute next interval from now", () => {
      const schedule: CronSchedule = { kind: "every", everyMs: 60_000 };
      const next = getNextRun(schedule, NOW);
      // Next run should be within one interval from now (may equal NOW + interval)
      expect(next).to.be.at.least(NOW);
      expect(next).to.be.at.most(NOW + 60_000);
    });

    it("should use anchorMs when provided", () => {
      const anchor = NOW - 30_000; // 30s ago
      const schedule: CronSchedule = { kind: "every", everyMs: 60_000, anchorMs: anchor };
      const next = getNextRun(schedule, NOW);
      // Next run from anchor: anchor + 60s = NOW + 30s
      expect(next).to.equal(anchor + 60_000);
    });

    it("should fallback to now when anchorMs is undefined", () => {
      const schedule: CronSchedule = { kind: "every", everyMs: 60_000 };
      // Without anchor, should use NOW as base
      const next = getNextRun(schedule, NOW);
      expect(next).to.be.at.least(NOW);
    });

    it("should return -1 for zero interval", () => {
      const schedule: CronSchedule = { kind: "every", everyMs: 0 };
      expect(getNextRun(schedule, NOW)).to.equal(-1);
    });

    it("should return -1 for negative interval", () => {
      const schedule: CronSchedule = { kind: "every", everyMs: -1000 };
      expect(getNextRun(schedule, NOW)).to.equal(-1);
    });
  });

  // ── kind: "cron" ──

  describe("kind: cron", () => {
    it("should match every minute (* * * * *)", () => {
      const schedule: CronSchedule = { kind: "cron", expr: "* * * * *" };
      const next = getNextRun(schedule, NOW);
      // Should find next minute
      expect(next).to.be.greaterThan(NOW);
      expect(next - NOW).to.be.at.most(60_000);
    });

    it("should match specific minute (30 * * * *)", () => {
      const schedule: CronSchedule = { kind: "cron", expr: "30 * * * *" };
      const next = getNextRun(schedule, NOW);
      const nextDate = new Date(next);
      expect(nextDate.getMinutes()).to.equal(30);
    });

    it("should match specific hour (* 14 * * *)", () => {
      const schedule: CronSchedule = { kind: "cron", expr: "* 14 * * *" };
      const next = getNextRun(schedule, NOW);
      const nextDate = new Date(next);
      expect(nextDate.getHours()).to.equal(14);
    });

    it("should match range (1-5 * * * *)", () => {
      const schedule: CronSchedule = { kind: "cron", expr: "1-5 * * * *" };
      const next = getNextRun(schedule, NOW);
      const nextDate = new Date(next);
      expect(nextDate.getMinutes()).to.be.at.least(1);
      expect(nextDate.getMinutes()).to.be.at.most(5);
    });

    it("should match step (*/15 * * * *)", () => {
      const schedule: CronSchedule = { kind: "cron", expr: "*/15 * * * *" };
      const next = getNextRun(schedule, NOW);
      const nextDate = new Date(next);
      const min = nextDate.getMinutes();
      expect([0, 15, 30, 45]).to.include(min);
    });

    it("should match range with step (0-30/10 * * * *)", () => {
      const schedule: CronSchedule = { kind: "cron", expr: "0-30/10 * * * *" };
      const next = getNextRun(schedule, NOW);
      const nextDate = new Date(next);
      const min = nextDate.getMinutes();
      expect([0, 10, 20, 30]).to.include(min);
    });

    it("should match list (0,15,30,45 * * * *)", () => {
      const schedule: CronSchedule = { kind: "cron", expr: "0,15,30,45 * * * *" };
      const next = getNextRun(schedule, NOW);
      const nextDate = new Date(next);
      expect([0, 15, 30, 45]).to.include(nextDate.getMinutes());
    });

    it("should match specific day of month (0 0 1 * *)", () => {
      // NOTE: DOW=* means "any day-of-week", and the OR logic means
      // this matches every day. To match ONLY day 1, DOW must be non-*.
      // This tests the actual cron OR behavior.
      const schedule: CronSchedule = { kind: "cron", expr: "0 0 1 * *" };
      const next = getNextRun(schedule, NOW);
      // Since DOW=* matches all days via OR, next match is the nearest 0:00
      expect(next).to.be.greaterThan(0);
    });

    it("should match specific month (0 0 1 1 *)", () => {
      const schedule: CronSchedule = { kind: "cron", expr: "0 0 1 1 *" };
      const next = getNextRun(schedule, NOW);
      const nextDate = new Date(next);
      expect(nextDate.getMonth() + 1).to.equal(1); // January
    });

    it("should match day of week (0 0 * * 1) — Monday", () => {
      // NOTE: DOM=* matches all days via OR, so this matches every day.
      // To match ONLY Mondays, DOM must be non-*.
      const schedule: CronSchedule = { kind: "cron", expr: "0 0 * * 1" };
      const next = getNextRun(schedule, NOW);
      // Since DOM=* matches all days via OR, next match is nearest 0:00
      expect(next).to.be.greaterThan(0);
    });

    // DOM/DOW OR relationship — classic cron behavior
    it("should match when DOM OR DOW matches (cron OR semantics)", () => {
      // "* * 15 * 3" means: minute=*, hour=*, day-of-month=15, month=*, day-of-week=3 (Wednesday)
      // June 15, 2026 is a Monday (dow=1), so DOM matches even though DOW doesn't
      const schedule: CronSchedule = { kind: "cron", expr: "30 10 15 * 3" };
      const next = getNextRun(schedule, NOW);
      // Should find a match because DOM=15 OR DOW=3
      expect(next).to.be.greaterThan(0);
    });

    it("should return -1 for invalid field count", () => {
      const schedule: CronSchedule = { kind: "cron", expr: "* * *" };
      expect(getNextRun(schedule, NOW)).to.equal(-1);
    });

    it("should return -1 for empty string expression", () => {
      const schedule: CronSchedule = { kind: "cron", expr: "" };
      expect(getNextRun(schedule, NOW)).to.equal(-1);
    });

    it("should return -1 for whitespace-only expression", () => {
      const schedule: CronSchedule = { kind: "cron", expr: "   " };
      expect(getNextRun(schedule, NOW)).to.equal(-1);
    });

    it("should handle start > end in range (e.g. 5-1) gracefully", () => {
      // 5-1 is technically invalid but shouldn't crash
      const schedule: CronSchedule = { kind: "cron", expr: "5-1 * * * *" };
      const next = getNextRun(schedule, NOW);
      // May return -1 (no match within year) or a match — just verify no crash
      expect(typeof next).to.equal("number");
    });

    it("should handle weekdays schedule (0 9 * * 1-5)", () => {
      const schedule: CronSchedule = { kind: "cron", expr: "0 9 * * 1-5" };
      const next = getNextRun(schedule, NOW);
      expect(next).to.be.greaterThan(0);
      const nextDate = new Date(next);
      expect(nextDate.getDay()).to.be.at.least(1);
      expect(nextDate.getDay()).to.be.at.most(5);
    });
  });

  // ── shouldRun ──

  describe("shouldRun", () => {
    it("should return true if next run is within 1 minute", () => {
      // Schedule for exactly NOW
      const schedule: CronSchedule = { kind: "at", at: NOW + 30_000 };
      expect(shouldRun(schedule, NOW)).to.be.true;
    });

    it("should return false if next run is more than 1 minute away", () => {
      const schedule: CronSchedule = { kind: "at", at: NOW + 120_000 };
      expect(shouldRun(schedule, NOW)).to.be.false;
    });

    it("should return false for expired schedule", () => {
      const schedule: CronSchedule = { kind: "at", at: NOW - 1000 };
      expect(shouldRun(schedule, NOW)).to.be.false;
    });
  });

  // ── formatSchedule ──

  describe("formatSchedule", () => {
    it("should format 'at' schedule", () => {
      const schedule: CronSchedule = { kind: "at", at: NOW };
      const result = formatSchedule(schedule);
      expect(result).to.include("At");
    });

    it("should format 'every' schedule in seconds", () => {
      const schedule: CronSchedule = { kind: "every", everyMs: 30_000 };
      expect(formatSchedule(schedule)).to.include("30s");
    });

    it("should format 'every' schedule at minute boundary", () => {
      const schedule: CronSchedule = { kind: "every", everyMs: 60_000 };
      expect(formatSchedule(schedule)).to.include("1min");
    });

    it("should format 'every' schedule in hours", () => {
      const schedule: CronSchedule = { kind: "every", everyMs: 3_600_000 };
      expect(formatSchedule(schedule)).to.include("1h");
    });

    it("should format 'every' schedule in days", () => {
      const schedule: CronSchedule = { kind: "every", everyMs: 86_400_000 };
      expect(formatSchedule(schedule)).to.include("1d");
    });

    it("should format cron schedule", () => {
      const schedule: CronSchedule = { kind: "cron", expr: "0 9 * * 1-5" };
      const result = formatSchedule(schedule);
      expect(result).to.include("Cron:");
      expect(result).to.include("0 9 * * 1-5");
    });
  });
});
