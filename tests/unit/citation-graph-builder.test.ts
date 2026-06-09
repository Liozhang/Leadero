import { expect } from "chai";
import { yearToColor } from "../../src/core/citation/CitationGraphBuilder";

// ─── yearToColor ──────────────────────────────────────────────────

describe("yearToColor", () => {
  it("should return blue for oldest year (minYear)", () => {
    expect(yearToColor(2020, 2020, 2030)).to.equal("#2ea8e5");
  });

  it("should return red for newest year (maxYear)", () => {
    expect(yearToColor(2030, 2020, 2030)).to.equal("#dc2626");
  });

  it("should return green for middle year", () => {
    const color = yearToColor(2025, 2020, 2030);
    expect(color).to.equal("#16a34a");
  });

  it("should return blue when minYear equals maxYear", () => {
    expect(yearToColor(2025, 2025, 2025)).to.equal("#2ea8e5");
  });

  it("should return blue when maxYear < minYear", () => {
    expect(yearToColor(2025, 2030, 2020)).to.equal("#2ea8e5");
  });

  it("should clamp out-of-range years", () => {
    // Below minYear → same as minYear (blue)
    expect(yearToColor(2010, 2020, 2030)).to.equal("#2ea8e5");
    // Above maxYear → same as maxYear (red)
    expect(yearToColor(2040, 2020, 2030)).to.equal("#dc2626");
  });

  it("should return a valid hex color", () => {
    const color = yearToColor(2023, 2020, 2030);
    expect(color).to.match(/^#[0-9a-f]{6}$/);
  });

  it("should produce continuous gradient (adjacent years differ)", () => {
    const c1 = yearToColor(2023, 2020, 2030);
    const c2 = yearToColor(2024, 2020, 2030);
    // Adjacent years should produce different colors
    expect(c1).to.not.equal(c2);
  });
});
