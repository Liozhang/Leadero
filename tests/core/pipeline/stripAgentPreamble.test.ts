/**
 * Unit tests for stripAgentPreamble — conservative stripping of conversational
 * agent chatter before the first markdown heading in review-phase output.
 *
 * Regression scope (P0, 2026-08-24): during a revision round whose tool call
 * was blocked by a whitebox interrupt, the model opened its response with
 * "I cannot create a new note due to the current whitebox interrupt. Instead,
 * I will provide the complete revised report directly in this response…" —
 * that preamble shipped verbatim as the report's opening paragraph.
 */
import { describe, it, expect } from "vitest";
import { stripAgentPreamble } from "../../../src/core/pipeline/presets/research-task/shared-helpers";

const APOLOGY =
  "I cannot create a new note due to the current whitebox interrupt. Instead, I will provide the complete revised report directly in this response, incorporating all required fixes.";

const REPORT = [
  "# 器官组织特异性cfDNA甲基化",
  "",
  "## 摘要",
  "正文第一段。",
].join("\n");

describe("stripAgentPreamble", () => {
  it("strips a short apology preamble before the report heading", () => {
    const out = stripAgentPreamble(`${APOLOGY}\n\n${REPORT}`);
    expect(out.startsWith("# 器官组织特异性cfDNA甲基化")).toBe(true);
    expect(out).not.toContain("whitebox interrupt");
  });

  it("leaves content that already starts with a heading untouched", () => {
    expect(stripAgentPreamble(REPORT)).toBe(REPORT);
  });

  it("keeps heading-less prose intact (could be a legitimate intro)", () => {
    const noHeading = "This report examines cfDNA methylation markers.\n\nSecond paragraph.";
    expect(stripAgentPreamble(noHeading)).toBe(noHeading);
  });

  it("keeps long leading prose (over the preamble budget) even when a heading follows", () => {
    const longIntro = "x".repeat(601);
    expect(stripAgentPreamble(`${longIntro}\n\n${REPORT}`)).toContain(longIntro);
  });

  it("strips generic model chatter ('Sure, here is the report…')", () => {
    const out = stripAgentPreamble(`Sure! Here is the merged final report:\n\n${REPORT}`);
    expect(out.startsWith("# ")).toBe(true);
  });

  it("handles empty / whitespace-only input", () => {
    expect(stripAgentPreamble("")).toBe("");
    expect(stripAgentPreamble("   \n  ")).toBe("");
  });

  it("does not touch content after the first heading", () => {
    const out = stripAgentPreamble(`${APOLOGY}\n${REPORT}`);
    // The report body — including any later prose — survives verbatim below the heading.
    expect(out).toBe(REPORT);
  });
});
