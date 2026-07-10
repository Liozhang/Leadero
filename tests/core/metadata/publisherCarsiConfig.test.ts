import { describe, it, expect } from "vitest";
import {
  CARSI_PUBLISHER_CONFIGS,
  findCarsiConfig,
} from "../../../src/core/metadata/publisherCarsiConfig";

describe("CARSI publisher configs", () => {
  it("覆盖主要出版商（至少 8 家）", () => {
    expect(CARSI_PUBLISHER_CONFIGS.length).toBeGreaterThanOrEqual(8);
  });

  it("每个 config 有 loginUrl + domains + doiPrefixes", () => {
    for (const c of CARSI_PUBLISHER_CONFIGS) {
      expect(typeof c.loginUrl).toBe("string");
      expect(c.loginUrl.startsWith("http")).toBe(true);
      expect(c.domains.length).toBeGreaterThan(0);
      expect(c.doiPrefixes.length).toBeGreaterThan(0);
    }
  });

  it("findCarsiConfig 按 DOI prefix 匹配", () => {
    // sciencedirect = Elsevier 10.1016
    const sd = findCarsiConfig("10.1016/j.cell.2024.01.001");
    expect(sd).not.toBeNull();
    expect(sd!.domains).toContain("sciencedirect.com");
    expect(sd!.loginUrl).toContain("sciencedirect.com");
  });

  it("未知 DOI prefix → null", () => {
    expect(findCarsiConfig("10.9999/unknown")).toBeNull();
  });
});
