// Extract skill name/description from SkillManager.ts
// Run: node scripts/extract-skill-i18n.mjs > temp-skills.txt

const fs = require('fs');
const path = require('path');

const content = fs.readFileSync('src/core/skill/SkillManager.ts', 'utf-8');

// 提取每个 skill 对象的 id, name, description
// 匹配模式: { id: "xxx", name: "...", description: "...", ... }
const skillRegex = /{\s*id:\s*"([^"]+)"[\s\S]*?name:\s*"([^"]+)"[\s\S]*?description:\s*"([^"]+)"/g;

const skills = [];
let match;
while ((match = skillRegex.exec(content)) !== null) {
  const [, id, name, description] = match;
  skills.push({ id, name, description });
}

console.log(`Found ${skills.length} skills:\n`);
skills.forEach(s => {
  console.log(`${s.id} | ${s.name} | ${s.description.substring(0, 60)}...`);
});

// 输出 FTL 条目
console.log('\n=== FTL entries ===\n');
skills.forEach(s => {
  console.log(`skill-${s.id}-name = ${s.name}`);
  console.log(`skill-${s.id}-desc = ${s.description}`);
  console.log('');
});
