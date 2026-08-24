#!/usr/bin/env node
/**
 * gen-prototype-tokens.cjs — 从真实 token 链生成原型 token 块（消灭手抄漂移）。
 *
 * 背景：docs/redesign-prototype.html 的 :root 值原为手抄快照，已实际发生漂移
 * （--text-2/--text-3 抄到暗色块值、--ok/--warn 为手挑色而非真 accent、等级点
 * 阶梯为发明值）。真实链（leadero-tokens.css）的映射目标全部本地闭合——
 * zotero-vars.json 只是名字契约（无值），故纯静态解析可行，不需要运行时。
 *
 * 行为：
 *   1. 读 leadero-tokens.css，剥掉 /* ... *​/ 注释与 @media(prefers-color-scheme: dark)
 *      块（原型仅明色）；
 *   2. 按下方 MAPPING（原型名 → 真实表达式）迭代解析 var() 链至字面值；
 *   3. 替换原型 HTML 中 @proto-tokens:start/end 标记之间的内容；
 *   4. 打印逐 token 漂移报告（与标记区当前值对比），有任何无法解析的映射
 *      则退出码 1（CI 友好）。
 *
 * 跑法：npm run gen:proto-tokens（改真 token 后重跑）。
 * 标记区之外的原型专属值（--hm/--s10 等，无真实对应）留在手管区，本脚本不碰。
 *
 * @module scripts/gen-prototype-tokens.cjs
 */

"use strict";

const fs = require("node:fs");
const path = require("node:path");

const ROOT = path.join(__dirname, "..");
const TOKENS_CSS = path.join(ROOT, "addon/content/chat/react/leadero-tokens.css");
const PROTOTYPE = path.join(ROOT, "docs/redesign-prototype.html");
const START = "/* @proto-tokens:start";
const END = "/* @proto-tokens:end */";

/** 原型 token → 真实表达式（tokens.css 内定义或其 var() 链）。 */
const MAPPING = [
  // 色板：黑白灰 + 品牌红 + 语义点色
  ["ink", "--primary", "黑实心（按钮/开关/选中 chip 底）"],
  ["ink-strong", "--fill-primary", "主文字 / 数据大字"],
  ["text-2", "--fill-secondary", "次级文字"],
  ["text-3", "--fill-tertiary", "三级文字"],
  ["line-strong", "--hub-hairline", "节间规则线（深）"],
  ["line", "--hub-row-divider", "行分割线（浅）"],
  ["surface", "--hub-bg-page", "唯一材质：页面底"],
  ["hover", "--hub-bg-hover", "hover 灯罩唯一通道"],
  ["brand", "--leadero-brand", "品牌红：唯一功能色"],
  ["ok", "--accent-green", ""],
  ["warn", "--accent-yellow", ""],
  ["danger", "--accent-red", ""],
  ["info", "--accent-blue", ""],
  // 半径两族
  ["r-btn", "--radius-btn", "控件族 8px"],
  ["r", "--radius", "表面族 2px"],
  // 间距（4px 网格；刻度真源止于 space-8）
  ["s1", "--space-1", ""], ["s2", "--space-2", ""], ["s3", "--space-3", ""],
  ["s4", "--space-4", ""], ["s5", "--space-5", ""], ["s6", "--space-6", ""],
  ["s8", "--space-8", ""],
  // 字体（真源无 Inter —— 系统栈即真机所得；衬线 = Newsreader 学术档）
  ["sans", "--font-sans", ""],
  ["serif", "--font-serif", "Newsreader 学术正文"],
  ["mono", "--font-mono", ""],
  // 浮层（阴影唯一合法层）
  ["shadow-pop", "--shadow-md", ""],
  // 数据可视化点色（色语义只在点）
  ["t-method", "--type-method", ""], ["t-theory", "--type-theory", ""],
  ["t-fact", "--type-fact", ""], ["t-metric", "--type-metric", ""],
  ["t-problem", "--type-problem", ""], ["t-tool", "--type-tool", ""],
  // 概念层级 L1–L5（真身=半透明蓝阶梯 → 深蓝）
  ["l1", "--brain-dot-L1", ""], ["l2", "--brain-dot-L2", ""],
  ["l3", "--brain-dot-L3", ""], ["l4", "--brain-dot-L4", ""],
  ["l5", "--brain-dot-L5", ""],
];

// ── 1. 解析 tokens.css（剥注释 + 剥暗色媒体块） ─────────────────────

let css = fs.readFileSync(TOKENS_CSS, "utf8");
// 剥 /* */ 注释（保留换行以便报错行号可读性；此处无报错需求，直接删）
css = css.replace(/\/\*[\s\S]*?\*\//g, "");
// 剥 @media (prefers-color-scheme: dark) { ... }（平衡花括号扫描）
{
  let out = "";
  let i = 0;
  const needle = "@media";
  while (i < css.length) {
    const at = css.indexOf(needle, i);
    if (at === -1) { out += css.slice(i); break; }
    // 仅处理 dark 块；其余 @media 原样保留
    const head = css.slice(at, at + 80);
    if (!/prefers-color-scheme:\s*dark/.test(head)) {
      const nextBrace = css.indexOf("{", at);
      out += css.slice(i, nextBrace + 1);
      i = nextBrace + 1;
      continue;
    }
    out += css.slice(i, at);
    const braceOpen = css.indexOf("{", at);
    let depth = 0, j = braceOpen;
    for (; j < css.length; j++) {
      if (css[j] === "{") depth++;
      else if (css[j] === "}") { depth--; if (depth === 0) break; }
    }
    i = j + 1;
  }
  css = out;
}

const defs = new Map();
for (const m of css.matchAll(/--([A-Za-z0-9-]+)\s*:\s*([^;]+);/g)) {
  defs.set(m[1], m[2].trim());
}

// ── 2. var() 链解析 ────────────────────────────────────────────────

/** 迭代展开 var() 链（含 fallback，允许一层嵌套括号），最多 12 层；失败返回 null。 */
function resolveValue(expr) {
  let cur = expr;
  for (let depth = 0; depth < 12; depth++) {
    if (!cur.includes("var(")) return cur;
    const before = cur;
    // 哨兵占位：先换成 \u0000N\u0000 再回填原值，避免占位括号污染字体栈/rgba
    const stash = [];
    cur = cur.replace(
      /var\((--[A-Za-z0-9-]+)(?:\s*,\s*((?:[^()]|\([^()]*\))*))?\)/g,
      (_all, name, fallback) => {
        const v = defs.get(name.slice(2));
        const val =
          v !== undefined ? v : fallback !== undefined ? fallback.trim() : null;
        if (val === null) return "\u0000FAIL\u0000";
        stash.push(val);
        return "\u0000" + (stash.length - 1) + "\u0000";
      },
    );
    if (cur.includes("FAIL")) return null;
    cur = cur.replace(/\u0000(\d+)\u0000/g, (_m, i) => stash[Number(i)]);
    if (cur === before) return cur;
  }
  return cur.includes("var(") ? null : cur;
}

// ── 3. 生成 + 替换标记区 ───────────────────────────────────────────

const lines = [];
const report = [];
const unresolved = [];

// 读取标记区当前值（漂移对比用）
const html = fs.readFileSync(PROTOTYPE, "utf8");
const startIdx = html.indexOf(START);
const endIdx = html.indexOf(END);
const prevValues = new Map();
if (startIdx !== -1 && endIdx !== -1) {
  const block = html.slice(startIdx, endIdx);
  for (const m of block.matchAll(/--([A-Za-z0-9-]+)\s*:\s*([^;]+);/g)) {
    prevValues.set(m[1], m[2].trim());
  }
}

for (const [protoName, realExpr, note] of MAPPING) {
  const value = realExpr.startsWith("--")
    ? resolveValue(`var(${realExpr})`)
    : resolveValue(realExpr);
  if (value === null) {
    unresolved.push(`${protoName} ← ${realExpr}`);
    continue;
  }
  const pad = protoName.padEnd(11);
  const cmt = note ? ` /* ${note} */` : "";
  lines.push(`  --${pad}: ${value};${cmt}`);
  const prev = prevValues.get(protoName);
  report.push({
    protoName,
    prev,
    value,
    changed: prev !== undefined && prev !== value,
    fresh: prev === undefined,
  });
}

if (unresolved.length) {
  console.error("✘ 未解析映射（真实 token 缺失或链断裂）：");
  for (const u of unresolved) console.error("  " + u);
  console.error("  修正 MAPPING 或补 tokens.css 后重跑。原型未改动。");
  process.exit(1);
}

const banner =
  `${START} — 由 scripts/gen-prototype-tokens.cjs 生成，勿手编。\n` +
  `     源 = addon/content/chat/react/leadero-tokens.css（明色、剥 @media dark）。\n` +
  `     重跑：npm run gen:proto-tokens（改真 token 后执行，值漂移归零） */`;
const generated = banner + "\n" + lines.join("\n") + "\n  " + END;

if (startIdx === -1 || endIdx === -1) {
  console.error("✘ 原型中未找到 @proto-tokens 标记区。原型未改动。");
  process.exit(1);
}
const next =
  html.slice(0, startIdx) + generated + html.slice(endIdx + END.length);
fs.writeFileSync(PROTOTYPE, next);

// ── 4. 漂移报告 ───────────────────────────────────────────────────

const changed = report.filter((r) => r.changed);
const fresh = report.filter((r) => r.fresh);
const same = report.length - changed.length - fresh.length;
console.log(`✔ ${report.length} 个 token 已生成并写入标记区`);
console.log(`  与标记区旧值一致：${same} · 漂移已修正：${changed.length} · 首次登记：${fresh.length}`);
if (changed.length) {
  console.log("  漂移明细（旧 → 新）：");
  for (const r of changed) {
    console.log(`    --${r.protoName}: ${r.prev}  →  ${r.value}`);
  }
}
