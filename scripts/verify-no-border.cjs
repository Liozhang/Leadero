// scripts/verify-no-border.cjs
// 用法: node scripts/verify-no-border.cjs "<selector>" [<file>]
// 默认 file = addon/content/chat/react/leadero-shared.css
// exit 0 = 无 visible border（通过）；exit 1 = 有 visible border（失败）；exit 2 = selector 未找到
const fs = require('fs');
const path = require('path');
const sel = process.argv[2];
const file = process.argv[3] || 'addon/content/chat/react/leadero-shared.css';
const css = fs.readFileSync(file, 'utf8');
const escaped = sel.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const re = new RegExp(escaped + '\\s*\\{[^}]*\\}', 'm');
const m = css.match(re);
if (!m) { console.error('NOT_FOUND: ' + sel); process.exit(2); }
// Extract all border declarations
const borderDeclarations = m[0].match(/^\s*(border|border-left|border-right|border-top|border-bottom)\s*:[^;]+/gm) || [];
// Check if any border declaration is NOT none/0
const hasVisibleBorder = borderDeclarations.some(decl => !/\b(none|0)\b/.test(decl));
console.log(hasVisibleBorder ? 'HAS_BORDER: ' + sel : 'NO_BORDER: ' + sel);
process.exit(hasVisibleBorder ? 1 : 0);
