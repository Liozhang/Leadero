// 品牌图标光栅导出：icon.svg / toolbar.svg → docs/assets/brand/*.png
// 源 SVG 用 context-fill（Zotero/Firefox chrome 专属），resvg 不识别，
// 导出前须替换为实色墨色：light = 浅底深字，inverse = 深底浅字。
// 用法：node scripts/export-brand-icons.mjs
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { Resvg } from "@resvg/resvg-js";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
// 小尺寸（≤32）用 toolbar.svg 出：它是小尺寸光学专用稿，笔画比例更粗，
// 从 96 主稿直接缩到 16px 会丢掉圆头笔触。
const SOURCES = [
  { file: "addon/content/icons/icon.svg", sizes: [48, 96, 256, 512] },
  { file: "addon/content/icons/toolbar.svg", sizes: [16, 32] },
];
const INKS = {
  "": "#1a1a1a", // 浅底用（沿用 context-fill 化之前的硬编码墨色）
  "-inverse": "#fafafa", // 深底用
};
const outDir = join(root, "docs/assets/brand");
mkdirSync(outDir, { recursive: true });

for (const { file, sizes } of SOURCES) {
  const srcSvg = readFileSync(join(root, file), "utf8");
  for (const [suffix, ink] of Object.entries(INKS)) {
    const svg = srcSvg.replaceAll("context-fill", ink);
    for (const size of sizes) {
      const png = new Resvg(svg, { fitTo: { mode: "width", value: size } }).render();
      const outFile = join(outDir, `leadero-icon-${size}${suffix}.png`);
      writeFileSync(outFile, png.asPng());
      console.log(`✓ ${outFile} (${size}×${size}) ← ${file}`);
    }
  }
}
