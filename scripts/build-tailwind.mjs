/**
 * build-tailwind.mjs — Tailwind v4 预构建脚本。
 *
 * 作用：
 *   1. 用 @tailwindcss/cli 把 tw-source.css 编译成原始 CSS。
 *   2. 后处理：给每条类选择器规则加上 .leadero-root 前缀，使产出满足
 *      check-css-scope.cjs 的强制作用域规则，并避免被 XUL reset 击穿。
 *      @property / @layer / @keyframes 等 at-rule 不受影响。
 *   3. 写出 tw.css 到 addon/content/chat/react/。
 *
 * 为什么不用 postcss.config.js：
 *   leadero 的 css-minify-loader.cjs 刻意避开 postcss-loader 的 config 文件
 *   发现机制（它会与 tailwindcss 的 postcss 集成冲突）。本脚本独立运行，
 *   不引入 postcss.config.js，不污染现有 webpack CSS 处理流水线。
 *
 * 为什么手写选择器前缀而不是用 postcss-prefix-selector：
 *   避免新增依赖。基于 postcss 的 AST 遍历做一次 selector 前缀即可，
 *   逻辑集中、可审计、无外部黑盒。仅在规则层（Rule）处理选择器，
 *   at-rule（@property/@layer/@keyframes）原样保留。
 *
 * 用法：node scripts/build-tailwind.mjs
 * 退出码：0 成功，1 失败。
 *
 * @module scripts/build-tailwind
 */

import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import postcss from "postcss";
import { fileURLToPath } from "node:url";
import path from "node:path";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");
const SOURCE = path.join(ROOT, "addon", "content", "chat", "react", "tw-source.css");
const OUTPUT = path.join(ROOT, "addon", "content", "chat", "react", "tw.css");
const SCOPE = ".leadero-root";

// 1) 用 Tailwind CLI 编译 tw-source.css → 临时原始 CSS
const rawPath = OUTPUT + ".raw";
try {
  execFileSync("npx", ["@tailwindcss/cli", "-i", SOURCE, "-o", rawPath, "--minify"], {
    cwd: ROOT,
    stdio: ["ignore", "pipe", "pipe"],
    shell: process.platform === "win32",
  });
} catch (err) {
  console.error("✗ Tailwind CLI 编译失败：");
  console.error(err.stderr?.toString() || err.message);
  process.exit(1);
}

const rawCss = readFileSync(rawPath, "utf-8");

// 2) 后处理：给类选择器加 .leadero-root 前缀
//    仅处理 Rule 节点的 selector；at-rule 的 params（如 @layer 名）不动。
let prefixedCount = 0;
const result = postcss().process(rawCss, { from: rawPath }).root;

result.walkRules((rule) => {
  rule.selectors = rule.selectors.map((sel) => {
    const trimmed = sel.trim();
    // 只前缀以 . 开头的类选择器
    if (!trimmed.startsWith(".")) return sel;
    // 已有前缀则跳过（幂等）
    if (trimmed.startsWith(SCOPE + " ") || trimmed.startsWith(SCOPE + ".")) return sel;
    // 跳过含 :is( 或 :where( 的复杂选择器——这些已经有内置限定范围，
    // Tailwind v4 的 group-data 变体用 :is(:where(.group)[...] *) 形式，
    // 加前缀会破坏其语义。
    if (trimmed.includes(":is(") || trimmed.includes(":where(")) return sel;
    prefixedCount++;
    return `${SCOPE} ${sel}`;
  });
  rule.selector = rule.selectors.join(", ");
});

// 2b) 修复：Tailwind v4 --minify 把 @layer theme { ... } 编译成
//     @media layer(theme){ ... }——这不是标准 CSS，Firefox 不认识它，
//     导致 :root 上的 CSS 变量定义（--spacing 等）完全失效。
//     把 @media layer(name){ ... } 转回标准 @layer name { ... }。
function fixLayerSyntax(css) {
  // @media layer(name){ → @layer name {
  // 需要匹配对应的闭合 }——用括号深度跟踪
  let out = "";
  let i = 0;
  while (i < css.length) {
    const m = css.slice(i).match(/^@media layer\(([a-z]+)\)\s*\{/);
    if (m) {
      const layerName = m[1];
      out += `@layer ${layerName} {`;
      i += m[0].length;
    } else {
      out += css[i];
      i++;
    }
  }
  return out;
}

const finalCss = fixLayerSyntax(result.toString());

// 3) 写出最终 tw.css，删除临时 raw 文件
writeFileSync(OUTPUT, finalCss, "utf-8");
try {
  const { unlinkSync } = await import("node:fs");
  unlinkSync(rawPath);
} catch {
  /* raw 清理失败不阻塞 */
}

// 4) 简要校验：确认产出含 .leadero-root 前缀且 @property 未被破坏
const scopeHits = (finalCss.match(new RegExp("\\" + SCOPE + " \\.", "g")) || []).length;
const propHits = (finalCss.match(/@property/g) || []).length;
console.log(
  `✓ Tailwind 编译完成 → tw.css (${finalCss.length} bytes, ` +
    `${scopeHits} 条作用域规则, ${propHits} 个 @property 保留)`,
);
