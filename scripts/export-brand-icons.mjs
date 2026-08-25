// 品牌图标光栅导出：icon.svg → docs/assets/brand/*.png
// 源 SVG 用 context-fill（Zotero/Firefox chrome 专属），resvg 不识别，
// 导出前须替换为实色墨色：light = 浅底深字，inverse = 深底浅字。
// 用法：node scripts/export-brand-icons.mjs
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { Resvg } from "@resvg/resvg-js";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const srcSvg = readFileSync(join(root, "addon/content/icons/icon.svg"), "utf8");

const INKS = {
  "": "#1a1a1a", // 浅底用（沿用 context-fill 化之前的硬编码墨色）
  "-inverse": "#fafafa", // 深底用
};
const SIZES = [16, 32, 48, 96, 256, 512];
const outDir = join(root, "docs/assets/brand");
mkdirSync(outDir, { recursive: true });

for (const [suffix, ink] of Object.entries(INKS)) {
  const svg = srcSvg.replaceAll("context-fill", ink);
  for (const size of SIZES) {
    const png = new Resvg(svg, { fitTo: { mode: "width", value: size } }).render();
    const file = join(outDir, `leadero-icon-${size}${suffix}.png`);
    writeFileSync(file, png.asPng());
    console.log(`✓ ${file} (${size}×${png.width === size ? size : png.height})`);
  }
}
