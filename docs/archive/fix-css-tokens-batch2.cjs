/**
 * ⚠️ 2026-08-21 一次性迁移脚本；仅作考古存档，严禁重跑。
 *
 * 此脚本曾将 16 个 layout token 误插入 Newsreader @font-face 块内
 *（addon/content/chat/react/leadero-tokens.css），导致全部 --layout-*
 * 在 chrome:// 协议下静默失效（自定义属性在 @font-face 内不生效）。
 * 根因：fallback 正则锚点打偏，命中的是 @font-face 闭括号而非 :root 末尾。
 * 修复见 addon/content/chat/react/leadero-tokens.css 2026-08-24 批注。
 *
 * Batch 2: Add new tokens for layout-specific dimensions + replace remaining hardcoded values.
 */

const fs = require('fs');
const path = require('path');

const base = 'D:/github_code/leadero/addon/content';

// ── 1. Add new tokens to leadero-tokens.css ──
const tokensPath = path.join(base, 'chat/react/leadero-tokens.css');
let tokens = fs.readFileSync(tokensPath, 'utf8');

const newTokens = `
  /* ── Layout dimensions (modal / sidebar / form / graph) ── */
  --layout-modal-sm: 360px;          /* shortcut capture modal min-width */
  --layout-modal-md: 480px;          /* shortcut capture / checkpoint dialog max-width */
  --layout-sidebar-min: 320px;       /* workspace left pane min-width */
  --layout-sidebar-max: 560px;       /* workspace left pane max-width */
  --layout-content-max: 420px;       /* settings form / wizard field max-width */
  --layout-tool-name-min: 140px;     /* tools list tool name min-width */
  --layout-graph-min-h: 300px;       /* dashboard graph min-height */
  --layout-bypass-max-h: 360px;      /* bypass whitelist max-height */
  --layout-api-key-right: 88px;      /* API key saved feedback right offset */
  --layout-phase-label-max: 64px;    /* research phase label max-width */
  --layout-model-switch-max: 280px;  /* model quick switch dropdown max-width */
  --space-15: 60px;                  /* item picker hero top margin */

  /* ── SVG / fill opacity ── */
  --fill-opacity-subtle: 0.18;       /* coverage shape */
`;

// Insert before the first `/* ── Semantic aliases ── */ comment or at end of component tokens section
const insertMarker = '  /* ── Semantic aliases ── */';
if (tokens.includes(insertMarker)) {
  tokens = tokens.replace(insertMarker, newTokens + '\n' + insertMarker);
} else {
  // Fallback: append before the final `}` of :root
  tokens = tokens.replace(/^(\s*\})\s*$/m, newTokens + '\n$1');
}

fs.writeFileSync(tokensPath, tokens);
console.log('leadero-tokens.css: added 13 new tokens');

// ── 2. Replace remaining hardcoded values ──

// leadero-hub.css
const hubPath = path.join(base, 'chat/react/leadero-hub.css');
let hub = fs.readFileSync(hubPath, 'utf8');

hub = hub.replace(/right: 88px;/g, 'right: var(--layout-api-key-right);');
hub = hub.replace(/min-width: 140px;/g, 'min-width: var(--layout-tool-name-min);');
hub = hub.replace(/min-width: 360px;/g, 'min-width: var(--layout-modal-sm);');
hub = hub.replace(/max-width: 480px;/g, 'max-width: var(--layout-modal-md);');
hub = hub.replace(/max-height: 360px;/g, 'max-height: var(--layout-bypass-max-h);');
hub = hub.replace(/min-width: 320px;/g, 'min-width: var(--layout-sidebar-min);');
hub = hub.replace(/max-width: 560px;/g, 'max-width: var(--layout-sidebar-max);');
hub = hub.replace(/min-height: 300px;/g, 'min-height: var(--layout-graph-min-h);');
hub = hub.replace(/max-width: 420px;/g, 'max-width: var(--layout-content-max);');

fs.writeFileSync(hubPath, hub);
console.log('leadero-hub.css: replaced all remaining layout dimensions');

// leadero-research-dash.css
const rdPath = path.join(base, 'chat/react/leadero-research-dash.css');
let rd = fs.readFileSync(rdPath, 'utf8');

rd = rd.replace(/max-width: 64px;/g, 'max-width: var(--layout-phase-label-max);');
rd = rd.replace(/fill-opacity: 0.18;/g, 'fill-opacity: var(--fill-opacity-subtle);');

fs.writeFileSync(rdPath, rd);
console.log('leadero-research-dash.css: replaced max-width:64px, fill-opacity:0.18');

// leadero-components.css
const compPath = path.join(base, 'chat/react/leadero-components.css');
let comp = fs.readFileSync(compPath, 'utf8');

comp = comp.replace(/max-width: 280px;/g, 'max-width: var(--layout-model-switch-max);');
comp = comp.replace(/margin: 60px auto var(--space-8);/g, 'margin: var(--space-15) auto var(--space-8);');

fs.writeFileSync(compPath, comp);
console.log('leadero-components.css: replaced max-width:280px, margin:60px');

console.log('\nBatch 2 complete: all tokenizable hardcoded values replaced.');
